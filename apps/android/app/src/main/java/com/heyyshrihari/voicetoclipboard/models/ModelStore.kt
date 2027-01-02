package com.heyyshrihari.voicetoclipboard.models

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.GZIPInputStream
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** The server's answer. [resumed]: it continues at the requested place instead of starting over. */
class Download(val body: InputStream, val resumed: Boolean)

/**
 * Keeps the speech models, unpacked and ready to load. Nothing is used unless its checksum matches.
 *
 * An interrupted download continues where it stopped, because phones often lose their connection.
 */
class ModelStore(
    private val directory: File,
    /** The files that the app brings along, or null. */
    private val bundled: (ModelFile) -> InputStream?,
    private val fetch: (ModelFile, from: Long) -> Download = ::fetchOverHttp,
    private val dispatcher: CoroutineDispatcher = Dispatchers.IO,
) {
    private val mutex = Mutex()

    fun isInstalled(file: ModelFile): Boolean = ready(file).exists()

    /** Returns the unpacked file if it can be had without the internet. */
    suspend fun local(file: ModelFile): File? = withContext(dispatcher) {
        mutex.withLock {
            val ready = ready(file)
            if (!ready.exists()) bundled(file)?.use { unpack(file, it) }
            ready.takeIf { it.exists() }
        }
    }

    /** Downloads the file if it is not there. Throws an [IOException] when that does not work. */
    suspend fun install(file: ModelFile, onProgress: (Long) -> Unit) {
        if (local(file) != null) return
        withContext(dispatcher) {
            mutex.withLock {
                if (ready(file).exists()) return@withLock
                directory.mkdirs()
                for (attempt in 1..ATTEMPTS) {
                    try {
                        download(file, onProgress)
                        part(file).inputStream().use { unpack(file, it) }
                        part(file).delete()
                        return@withLock
                    } catch (e: IOException) {
                        if (attempt == ATTEMPTS) throw e
                        delay(1000L shl (attempt - 1))
                    }
                }
            }
        }
    }

    /** Removes everything that is not in [files]. */
    suspend fun retainOnly(files: Set<ModelFile>) = withContext(dispatcher) {
        mutex.withLock {
            val keep = files.map { ready(it).name }
            directory.listFiles()?.filter { it.name !in keep }?.forEach { it.delete() }
        }
    }

    private suspend fun download(file: ModelFile, onProgress: (Long) -> Unit) {
        val part = part(file)
        // A complete part only waits for its check.
        if (part.length() >= file.bytes) return
        val answer = fetch(file, part.length())
        answer.body.use { body ->
            FileOutputStream(part, answer.resumed).use { out ->
                var size = if (answer.resumed) part.length() else 0
                body.copy { buffer, count ->
                    size += count
                    if (size > file.bytes) {
                        part.delete()
                        throw IOException("more data than expected")
                    }
                    out.write(buffer, 0, count)
                    onProgress(size)
                }
                if (size < file.bytes) throw IOException("the connection closed early")
            }
        }
    }

    /** Checks and unpacks at the same time. The file gets its name only when all of it is right. */
    private suspend fun unpack(file: ModelFile, packed: InputStream) {
        directory.mkdirs()
        val temporary = File(directory, "${file.sha256}.unpacking")
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            val checked = java.security.DigestInputStream(packed, digest)
            FileOutputStream(temporary).use { out ->
                val unpacked = GZIPInputStream(checked, BUFFER)
                unpacked.copy { buffer, count -> out.write(buffer, 0, count) }
                // Whatever follows the packed data belongs to the checksum too.
                checked.copy { _, _ -> }
                out.fd.sync()
            }
            val sha256 = digest.digest().joinToString("") { "%02x".format(it) }
            if (sha256 != file.sha256) throw IOException("checksum mismatch")
            if (!temporary.renameTo(ready(file))) throw IOException("cannot store the file")
        } catch (e: IOException) {
            // Damaged: the next attempt starts from the beginning.
            part(file).delete()
            throw e
        } finally {
            temporary.delete()
        }
    }

    private suspend fun InputStream.copy(write: (ByteArray, Int) -> Unit) {
        val scope = CoroutineScope(currentCoroutineContext())
        val buffer = ByteArray(BUFFER)
        while (true) {
            scope.ensureActive()
            val count = read(buffer)
            if (count < 0) return
            write(buffer, count)
        }
    }

    private fun ready(file: ModelFile) = File(directory, file.sha256)
    private fun part(file: ModelFile) = File(directory, "${file.sha256}.part")

    private companion object {
        const val ATTEMPTS = 3
        const val BUFFER = 64 * 1024
    }
}

private fun fetchOverHttp(file: ModelFile, from: Long): Download {
    val connection = URL(file.url).openConnection() as HttpURLConnection
    connection.connectTimeout = 20_000
    connection.readTimeout = 30_000
    // Without this, the system adds the model of the phone.
    connection.setRequestProperty("User-Agent", "Zuppi")
    // The file is packed already, and its size has to be the known one.
    connection.setRequestProperty("Accept-Encoding", "identity")
    if (from > 0) connection.setRequestProperty("Range", "bytes=$from-")
    return when (val status = connection.responseCode) {
        HttpURLConnection.HTTP_OK -> Download(connection.inputStream, resumed = false)
        HttpURLConnection.HTTP_PARTIAL -> Download(connection.inputStream, resumed = true)
        else -> {
            connection.disconnect()
            throw IOException("HTTP $status")
        }
    }
}

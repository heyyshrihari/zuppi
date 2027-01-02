package com.heyyshrihari.voicetoclipboard.models

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.zip.GZIPOutputStream
import kotlin.random.Random
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ModelStoreTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val content = Random(1).nextBytes(300_000)
    private val packed = ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(content) } }.toByteArray()
    private val file = ModelFile("test.gz", packed.size.toLong(), sha256(packed))
    private val requests = mutableListOf<Long>()

    private fun sha256(bytes: ByteArray) =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun TestScope.store(bundled: ByteArray? = null, answer: (Long) -> Download = { whole() }) = ModelStore(
        folder.root, { bundled?.let(::ByteArrayInputStream) }, { _, from -> requests += from; answer(from) },
        StandardTestDispatcher(testScheduler),
    )

    private fun whole(bytes: ByteArray = packed) = Download(ByteArrayInputStream(bytes), resumed = false)

    private suspend fun ModelStore.content() = local(file)?.readBytes()

    @Test
    fun `downloads, checks and unpacks`() = runTest {
        val store = store()
        assertNull(store.local(file))
        val progress = mutableListOf<Long>()
        store.install(file, progress::add)
        assertArrayEquals(content, store.content())
        assertEquals(file.bytes, progress.last())
        store.install(file) {}
        assertEquals(listOf(0L), requests)
        assertEquals(listOf(file.sha256), folder.root.list()!!.toList())
    }

    @Test
    fun `uses the file that came with the app`() = runTest {
        val store = store(bundled = packed)
        store.install(file) {}
        assertArrayEquals(content, store.content())
        assertEquals(emptyList<Long>(), requests)
    }

    @Test
    fun `continues an interrupted download`() = runTest {
        val store = store { from ->
            if (from == 0L) whole(packed.copyOf(100_000))
            else Download(ByteArrayInputStream(packed.copyOfRange(from.toInt(), packed.size)), resumed = true)
        }
        store.install(file) {}
        assertArrayEquals(content, store.content())
        assertEquals(listOf(0L, 100_000L), requests)
    }

    @Test
    fun `starts over when the server cannot continue`() = runTest {
        val store = store { if (requests.size == 1) whole(packed.copyOf(100_000)) else whole() }
        store.install(file) {}
        assertArrayEquals(content, store.content())
    }

    @Test
    fun `never keeps a damaged file`() = runTest {
        val damaged = packed.clone().also { it[1000] = (it[1000] + 1).toByte() }
        val store = store { whole(damaged) }
        try {
            store.install(file) {}
            fail()
        } catch (_: IOException) {
        }
        assertFalse(store.isInstalled(file))
        assertEquals(listOf(0L, 0L, 0L), requests)
        assertEquals(emptyList<String>(), folder.root.list()!!.toList())
    }

    @Test
    fun `never takes more than expected`() = runTest {
        val store = store { whole(packed + ByteArray(10)) }
        try {
            store.install(file) {}
            fail()
        } catch (_: IOException) {
        }
        assertFalse(store.isInstalled(file))
    }

    @Test
    fun `removes what is no longer needed`() = runTest {
        val store = store()
        store.install(file) {}
        store.retainOnly(setOf(file))
        assertTrue(store.isInstalled(file))
        store.retainOnly(emptySet())
        assertFalse(store.isInstalled(file))
    }
}

import java.io.File
import java.net.URI
import java.security.MessageDigest
import javax.inject.Inject
import org.gradle.api.DefaultTask
import org.gradle.api.GradleException
import org.gradle.api.file.ConfigurableFileCollection
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.file.FileSystemOperations
import org.gradle.api.file.RegularFileProperty
import org.gradle.api.provider.ListProperty
import org.gradle.api.provider.Property
import org.gradle.api.tasks.Input
import org.gradle.api.tasks.InputFile
import org.gradle.api.tasks.InputFiles
import org.gradle.api.tasks.Internal
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.PathSensitive
import org.gradle.api.tasks.PathSensitivity
import org.gradle.api.tasks.TaskAction
import org.gradle.process.ExecOperations

/** What all tasks with the Rust compiler share. It comes from rustup, in the version of `rust-toolchain.toml`. */
abstract class CargoTask : DefaultTask() {
    @get:Inject
    abstract val exec: ExecOperations

    @get:Inject
    abstract val files: FileSystemOperations

    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sources: ConfigurableFileCollection

    @get:Internal
    abstract val crate: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    protected fun built(path: String): File = crate.get().asFile.resolve("target/$path")

    protected fun cargo(arguments: List<String>, environment: Map<String, String> = emptyMap()) {
        // Android Studio does not know the paths of the terminal.
        val own = File(System.getProperty("user.home"), ".cargo/bin/cargo")
        exec.exec {
            workingDir = crate.get().asFile
            commandLine(listOf(if (own.exists()) own.path else "cargo") + arguments)
            environment(environment)
        }
    }
}

/** Compiles the speech engine for the processors of phones. */
abstract class BuildEngineTask : CargoTask() {
    @get:Input
    abstract val abis: ListProperty<String>

    @get:Input
    abstract val minSdk: Property<Int>

    @get:Input
    abstract val ndkVersion: Property<String>

    @get:Internal
    abstract val ndk: DirectoryProperty

    @TaskAction
    fun build() {
        files.delete { delete(output) }
        val host = if (System.getProperty("os.name").startsWith("Mac")) "darwin-x86_64" else "linux-x86_64"
        val tools = ndk.get().asFile.resolve("toolchains/llvm/prebuilt/$host/bin")
        for (abi in abis.get()) {
            val triple = TARGETS[abi] ?: throw GradleException("unknown processor: $abi")
            val home = System.getProperty("user.home")
            val root = crate.get().asFile.resolve("../..").canonicalPath
            val flags = listOf(
                // Required by Google Play: memory pages of 16 KB.
                "-Clink-arg=-Wl,-z,max-page-size=16384",
                // Keep local paths out of the published app. The last match wins, so the longer path comes last.
                "--remap-path-prefix=$home=/home",
                "--remap-path-prefix=$root=/src",
            )
            val variable = "CARGO_TARGET_${triple.uppercase().replace('-', '_')}_LINKER"
            cargo(
                listOf("build", "--release", "--locked", "--lib", "--target", triple),
                mapOf(
                    variable to tools.resolve("$triple${minSdk.get()}-clang").path,
                    "CARGO_ENCODED_RUSTFLAGS" to flags.joinToString("\u001f"),
                ),
            )
            files.copy {
                from(built("$triple/release/$LIBRARY"))
                into(output.dir(abi))
            }
        }
    }

    private companion object {
        const val LIBRARY = "libtinyasr_native.so"
        val TARGETS = mapOf("arm64-v8a" to "aarch64-linux-android", "x86_64" to "x86_64-linux-android")
    }
}

/** Writes the Kotlin code that calls the engine. */
abstract class GenerateBindingsTask : CargoTask() {
    @TaskAction
    fun generate() {
        files.delete { delete(output) }
        cargo(listOf("build", "--release", "--locked", "--lib"))
        val library = System.mapLibraryName("tinyasr_native")
        cargo(
            listOf("run", "--release", "--locked", "--features", "bindgen", "--bin", "uniffi-bindgen", "--") +
                listOf("generate", built("release/$library").path, "--language", "kotlin", "--no-format") +
                listOf("--out-dir", output.get().asFile.path),
        )
    }
}

/** Packs the files of English into the app, so that it works at once and offline. Downloaded once, then kept. */
abstract class BundleModelsTask : DefaultTask() {
    /** The list of the desktop app. */
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val registry: RegularFileProperty

    @get:Input
    abstract val names: ListProperty<String>

    @get:Internal
    abstract val cache: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @TaskAction
    fun bundle() {
        val text = registry.get().asFile.readText()
        val revision = Regex("MODEL_REVISION = '(\\w+)'").find(text)!!.groupValues[1]
        val target = output.get().asFile.resolve("models")
        target.deleteRecursively()
        target.mkdirs()
        for (name in names.get()) {
            val sha256 = Regex("""\}${Regex.escape(name)}`,\s+bytes: [\d_]+,\s+sha256: '(\w+)'""").find(text)?.groupValues?.get(1)
                ?: throw GradleException("$name is not in the registry")
            val cached = cache.get().asFile.resolve(sha256)
            if (!cached.exists() || digest(cached) != sha256) {
                cached.parentFile.mkdirs()
                val url = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/$revision/models/$name"
                logger.lifecycle("Downloading $url")
                URI(url).toURL().openStream().use { input -> cached.outputStream().use(input::copyTo) }
                if (digest(cached) != sha256) {
                    cached.delete()
                    throw GradleException("$url: wrong checksum")
                }
            }
            cached.copyTo(target.resolve("$sha256.model"))
        }
    }

    private fun digest(file: File) =
        MessageDigest.getInstance("SHA-256").digest(file.readBytes()).joinToString("") { "%02x".format(it) }
}

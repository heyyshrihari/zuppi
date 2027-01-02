package com.heyyshrihari.voicetoclipboard.models

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Phone and desktop must recognize with the same files. */
class ModelCatalogTest {
    private val registry = File("../../../packages/asr/src/registry.ts").readText()

    @Test
    fun `has the files of the desktop app`() {
        assertTrue(registry.contains("MODEL_REVISION = '${ModelCatalog.REVISION}'"))
        val files = Regex("""url: `\$\{BASE_URL}(.+?)`,\s+bytes: ([\d_]+),\s+sha256: '(\w+)'""").findAll(registry)
            .map { (name, bytes, sha256) -> ModelFile(name, bytes.replace("_", "").toLong(), sha256) }
            .associateBy { it.name }
        assertEquals(5, files.size)
        for (file in ModelCatalog.LANGUAGES.map { it.model } + ModelCatalog.VAD) assertEquals(files[file.name], file)
    }

    @Test
    fun `has the languages of the desktop app`() {
        val languages = Regex("""code: '(\w+)', name: '(.+?)', nativeName: '(.+?)', pack: '(.+?)'""").findAll(registry)
            .map { (code, name, native, pack) -> listOf(code, name, native, "$pack.tzf.gz") }.toList()
        assertEquals(languages, ModelCatalog.LANGUAGES.map { listOf(it.code, it.name, it.nativeName, it.model.name) })
    }

    private operator fun MatchResult.component1() = groupValues[1]
    private operator fun MatchResult.component2() = groupValues[2]
    private operator fun MatchResult.component3() = groupValues[3]
    private operator fun MatchResult.component4() = groupValues[4]
}

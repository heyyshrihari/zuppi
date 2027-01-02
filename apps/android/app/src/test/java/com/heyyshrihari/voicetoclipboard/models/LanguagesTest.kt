package com.heyyshrihari.voicetoclipboard.models

import java.io.IOException
import java.io.InputStream
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

@OptIn(ExperimentalCoroutinesApi::class)
class LanguagesTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val english = ModelCatalog.language("en")
    private val spanish = ModelCatalog.language("es")
    private val hindi = ModelCatalog.language("hi")
    private val telugu = ModelCatalog.language("te")
    private val saved = mutableListOf<String>()

    /** Nothing can be downloaded, as without the internet. */
    private fun TestScope.languages(): Languages {
        val store = ModelStore(
            folder.root, { null as InputStream? }, { _, _ -> throw IOException("offline") }, StandardTestDispatcher(testScheduler),
        )
        return Languages(backgroundScope, store, setOf(english.model, ModelCatalog.VAD), english) { saved += it.code }
    }

    private fun pretendInstalled(language: Language) = folder.newFile(language.model.sha256)

    @Test
    fun `a language that shares its file is there at once`() = runTest {
        val languages = languages()
        languages.choose(spanish)
        assertEquals(spanish, languages.choices.value.selected)
        assertEquals(listOf("es"), saved)
    }

    @Test
    fun `a failed download keeps the previous language`() = runTest {
        val languages = languages()
        pretendInstalled(Language("", "", "", ModelCatalog.VAD))
        languages.choose(hindi)
        assertEquals(hindi, languages.choices.value.downloading)
        testScheduler.advanceTimeBy(60_000)
        with(languages.choices.value) {
            assertEquals(english, selected)
            assertEquals(hindi, failed)
            assertNull(downloading)
        }
        assertEquals(emptyList<String>(), saved)
    }

    @Test
    fun `removes only what is not needed`() = runTest {
        pretendInstalled(hindi)
        pretendInstalled(telugu)
        val languages = languages()
        languages.choose(hindi)
        assertFalse(languages.canRemove(hindi))
        assertFalse(languages.canRemove(english))
        languages.remove(hindi)
        languages.remove(telugu)
        testScheduler.advanceTimeBy(1000)
        assertEquals(setOf(english.model, ModelCatalog.VAD, hindi.model), languages.choices.value.available)
    }
}

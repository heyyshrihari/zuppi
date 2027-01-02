package com.heyyshrihari.voicetoclipboard.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heyyshrihari.voicetoclipboard.BuildConfig
import com.heyyshrihari.voicetoclipboard.R
import com.heyyshrihari.voicetoclipboard.bubble.BubbleService
import com.heyyshrihari.voicetoclipboard.dictation.DictationController
import com.heyyshrihari.voicetoclipboard.dictation.DictationState
import com.heyyshrihari.voicetoclipboard.explain
import com.heyyshrihari.voicetoclipboard.models.Language
import com.heyyshrihari.voicetoclipboard.models.Languages
import com.heyyshrihari.voicetoclipboard.models.ModelCatalog
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt

/** Something that only Android's own settings can change. */
enum class Ask { Microphone, Overlay }

class HomeActions(
    val speak: () -> Unit,
    val switchBubble: (Boolean) -> Unit,
    /** Whether to open the settings that [Ask] is about. */
    val answer: (Boolean) -> Unit,
    val open: (String) -> Unit,
)

@Composable
fun HomeScreen(dictation: DictationController, languages: Languages, ask: Ask?, actions: HomeActions) {
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding(), Alignment.TopCenter) {
            Column(
                // On tablets, lines stay short enough to read.
                Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(horizontal = 20.dp, vertical = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Header()
                SpeakCard(dictation, actions.speak)
                BubbleCard(actions.switchBubble)
                LanguageCard(languages)
                Footer(actions.open)
            }
        }
    }
    ask?.let { AskDialog(it, actions.answer) }
}

@Composable
private fun Header() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(
                stringResource(R.string.app_name), Modifier.semantics { heading() },
                fontSize = 36.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold,
            )
            Text(stringResource(R.string.tagline), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 17.sp)
        }
    }
}

@Composable
private fun Card(content: @Composable () -> Unit) {
    Surface(
        Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant,
        contentColor = MaterialTheme.colorScheme.onSurface,
        content = { Column(Modifier.padding(vertical = 8.dp)) { content() } },
    )
}

@Composable
private fun SpeakCard(controller: DictationController, speak: () -> Unit) {
    val dictation by controller.dictation.collectAsStateWithLifecycle()
    val state = dictation.state
    val listening = state is DictationState.Listening
    val text = if (listening || state == DictationState.Finishing) dictation.transcript.liveText else dictation.finalText
    Card {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.fillMaxWidth().heightIn(min = 96.dp), Alignment.CenterStart) {
                if (text.isEmpty()) {
                    Text(
                        when (state) {
                            is DictationState.Listening -> stringResource(R.string.listening)
                            DictationState.NothingHeard -> stringResource(R.string.nothing_heard)
                            is DictationState.Failed -> stringResource(explain(state.problem))
                            else -> stringResource(R.string.try_hint)
                        },
                        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                        color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 20.sp, lineHeight = 28.sp,
                    )
                } else {
                    SelectionContainer { Text(text, fontSize = 20.sp, lineHeight = 28.sp) }
                }
            }
            Spacer(Modifier.height(16.dp))
            val (background, foreground) = when {
                listening -> colorResource(R.color.live) to colorResource(R.color.on_live)
                state == DictationState.Copied -> colorResource(R.color.done) to colorResource(R.color.on_done)
                else -> MaterialTheme.colorScheme.primary to MaterialTheme.colorScheme.onPrimary
            }
            Button(
                onClick = speak,
                modifier = Modifier.fillMaxWidth().height(60.dp),
                enabled = state != DictationState.Finishing,
                colors = ButtonDefaults.buttonColors(containerColor = background, contentColor = foreground),
            ) {
                if (listening) {
                    LevelBars(controller)
                    Spacer(Modifier.size(12.dp))
                }
                Text(
                    stringResource(
                        when {
                            listening -> R.string.stop_and_copy
                            state == DictationState.Finishing -> R.string.finishing
                            state == DictationState.Copied -> R.string.copied
                            else -> R.string.speak
                        },
                    ),
                    fontSize = 18.sp, fontWeight = FontWeight.SemiBold,
                )
            }
            if (listening) {
                TextButton(onClick = controller::cancel) { Text(stringResource(R.string.discard)) }
            }
        }
    }
}

/** The five bars of the icon, following the voice. */
@Composable
private fun LevelBars(controller: DictationController) {
    val level by controller.level.collectAsStateWithLifecycle()
    val color = colorResource(R.color.on_live)
    Canvas(Modifier.size(28.dp, 24.dp)) {
        BAR_WEIGHTS.forEachIndexed { index, weight ->
            val half = max(0.15f, (level.pow(0.6f) * 1.3f * weight).coerceAtMost(1f)) * 10.dp.toPx()
            val x = center.x + (index - 2) * 6.dp.toPx()
            drawLine(color, Offset(x, center.y - half), Offset(x, center.y + half), 3.dp.toPx(), StrokeCap.Round)
        }
    }
}

private val BAR_WEIGHTS = listOf(0.45f, 0.8f, 1f, 0.8f, 0.45f)

@Composable
private fun BubbleCard(switch: (Boolean) -> Unit) {
    val running by BubbleService.running.collectAsStateWithLifecycle()
    Card {
        Row(
            Modifier.fillMaxWidth()
                .toggleable(running, role = Role.Switch, onValueChange = switch)
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f).padding(end = 16.dp)) {
                Text(stringResource(R.string.floating_button), fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    stringResource(if (running) R.string.floating_button_on else R.string.floating_button_off),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            // The whole row is the switch.
            Switch(checked = running, onCheckedChange = null)
        }
    }
}

@Composable
private fun LanguageCard(languages: Languages) {
    val choices by languages.choices.collectAsStateWithLifecycle()
    Card {
        Text(
            stringResource(R.string.language),
            Modifier.padding(horizontal = 20.dp, vertical = 12.dp).semantics { heading() },
            fontSize = 18.sp, fontWeight = FontWeight.SemiBold,
        )
        Column(Modifier.selectableGroup()) {
            for (language in ModelCatalog.LANGUAGES) {
                val downloading = choices.downloading == language
                val available = language.model in choices.available
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 60.dp)
                        .selectable(choices.selected == language, role = Role.RadioButton) { languages.choose(language) }
                        .padding(start = 20.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(selected = choices.selected == language, onClick = null)
                    Column(Modifier.weight(1f).padding(horizontal = 16.dp, vertical = 8.dp)) {
                        Text(language.nativeName, fontSize = 17.sp)
                        Text(
                            when {
                                downloading -> stringResource(R.string.language_downloading, (choices.progress * 100).toInt())
                                choices.failed == language -> stringResource(R.string.language_failed)
                                available -> stringResource(R.string.language_ready)
                                else -> stringResource(R.string.language_download, (language.model.bytes / 1e6).roundToInt())
                            },
                            color = if (choices.failed == language) MaterialTheme.colorScheme.error
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 14.sp,
                        )
                        if (downloading) {
                            LinearProgressIndicator(progress = { choices.progress }, Modifier.fillMaxWidth().padding(top = 8.dp))
                        }
                    }
                    when {
                        downloading -> TextButton(onClick = languages::cancelDownload) { Text(stringResource(R.string.cancel)) }
                        available && language.model != choices.selected.model && languages.canRemove(language) ->
                            TextButton(onClick = { languages.remove(language) }) { Text(stringResource(R.string.remove)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Footer(open: (String) -> Unit) {
    Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
        Text(stringResource(R.string.privacy_title), fontWeight = FontWeight.SemiBold)
        Text(stringResource(R.string.privacy_text), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { open(BuildConfig.PRIVACY_URL) }, contentPadding = ButtonDefaults.TextButtonContentPadding) {
                Text(stringResource(R.string.privacy))
            }
            TextButton(onClick = { open(BuildConfig.SOURCE_URL) }) { Text(stringResource(R.string.source_code)) }
            Spacer(Modifier.weight(1f))
            Text(BuildConfig.VERSION_NAME, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp)
        }
    }
}

@Composable
private fun AskDialog(ask: Ask, answer: (Boolean) -> Unit) {
    val name = stringResource(R.string.app_name)
    AlertDialog(
        onDismissRequest = { answer(false) },
        title = { Text(stringResource(if (ask == Ask.Overlay) R.string.overlay_title else R.string.microphone_title)) },
        text = {
            Text(if (ask == Ask.Overlay) stringResource(R.string.overlay_text, name) else stringResource(R.string.microphone_text))
        },
        confirmButton = { TextButton(onClick = { answer(true) }) { Text(stringResource(R.string.open_settings)) } },
        dismissButton = { TextButton(onClick = { answer(false) }) { Text(stringResource(R.string.not_now)) } },
    )
}

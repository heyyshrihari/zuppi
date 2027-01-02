package com.heyyshrihari.voicetoclipboard.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.colorResource
import com.heyyshrihari.voicetoclipboard.R

/** Dark, as on the desktop. */
@Composable
fun ZuppiTheme(content: @Composable () -> Unit) {
    val canvas = colorResource(R.color.canvas)
    val raised = colorResource(R.color.raised)
    val ink = colorResource(R.color.ink)
    val onInk = colorResource(R.color.on_ink)
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = ink,
            onPrimary = onInk,
            background = canvas,
            onBackground = ink,
            surface = canvas,
            onSurface = ink,
            onSurfaceVariant = colorResource(R.color.ink_soft),
            surfaceVariant = raised,
            surfaceContainerHigh = raised,
            surfaceContainerHighest = raised,
            outline = colorResource(R.color.ink_soft),
            outlineVariant = colorResource(R.color.line),
            error = colorResource(R.color.warn),
            onError = colorResource(R.color.on_warn),
        ),
        content = content,
    )
}

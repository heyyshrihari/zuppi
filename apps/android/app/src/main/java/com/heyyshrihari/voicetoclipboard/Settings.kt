package com.heyyshrihari.voicetoclipboard

import android.content.Context
import androidx.core.content.edit
import com.heyyshrihari.voicetoclipboard.bubble.Placement
import com.heyyshrihari.voicetoclipboard.models.ModelCatalog

/** What the app remembers. Never any text. */
class Settings(context: Context) {
    private val store = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    var language: String
        get() = ModelCatalog.language(store.getString("language", null)).code
        set(value) = store.edit { putString("language", value) }

    /** Whether the user wants the floating button. */
    var bubble: Boolean
        get() = store.getBoolean("bubble", false)
        set(value) = store.edit { putBoolean("bubble", value) }

    /** How often the button has explained that the text was copied. */
    var copiedExplained: Int
        get() = store.getInt("copied_explained", 0)
        set(value) = store.edit { putInt("copied_explained", value) }

    fun placement(landscape: Boolean) = Placement(
        store.getBoolean(key(landscape, "right"), Placement.DEFAULT.onRight),
        store.getFloat(key(landscape, "height"), Placement.DEFAULT.height),
    )

    fun savePlacement(landscape: Boolean, placement: Placement) = store.edit {
        putBoolean(key(landscape, "right"), placement.onRight)
        putFloat(key(landscape, "height"), placement.height)
    }

    private fun key(landscape: Boolean, name: String) = "${if (landscape) "landscape" else "portrait"}_$name"
}

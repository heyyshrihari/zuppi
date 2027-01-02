package com.heyyshrihari.voicetoclipboard.models

/** Size and SHA-256 of the gzipped file. */
data class ModelFile(val name: String, val bytes: Long, val sha256: String) {
    val url get() = ModelCatalog.BASE_URL + name
}

data class Language(val code: String, val name: String, val nativeName: String, val model: ModelFile)

/** The same files and languages as on the desktop (packages/asr/src/registry.ts). A test compares the two. */
object ModelCatalog {
    const val REVISION = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239"
    const val BASE_URL = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/$REVISION/models/"

    val VAD = ModelFile(
        "silero_vad.onnx.gz", 1_936_861, "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
    )
    private val WESTERN = ModelFile(
        "en-es-it-pt.tzf.gz", 32_201_841, "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20",
    )
    private val HINDI = ModelFile(
        "hi-mr-ur.tzf.gz", 31_845_582, "e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed",
    )
    private val TELUGU = ModelFile(
        "ta-te-kn-ml.tzf.gz", 38_749_394, "650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853",
    )

    val LANGUAGES = listOf(
        Language("en", "English", "English", WESTERN),
        Language("hi", "Hindi", "हिन्दी", HINDI),
        Language("te", "Telugu", "తెలుగు", TELUGU),
        Language("es", "Spanish", "Español", WESTERN),
        Language("it", "Italian", "Italiano", WESTERN),
        Language("pt", "Portuguese", "Português", WESTERN),
    )
    val DEFAULT = LANGUAGES.first()

    fun language(code: String?): Language = LANGUAGES.find { it.code == code } ?: DEFAULT
}

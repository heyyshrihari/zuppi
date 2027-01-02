import groovy.json.JsonSlurper
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val root = rootDir.resolve("../..")
val engineCrate = root.resolve("rust/tinyasr-native")

// The name stays changeable in one place.
val branding = JsonSlurper().parseText(
    providers.fileContents(layout.projectDirectory.file("../../../packages/core/branding.json")).asText.get(),
) as Map<*, *>
val homepage = branding["homepage"] as String

// Signing details stay outside the project. Without them, the release is unsigned.
val signing = providers.gradleProperty("zuppi.signing").orNull?.let { file ->
    Properties().apply { File(file).inputStream().use { load(it) } }
}

android {
    namespace = "com.heyyshrihari.voicetoclipboard"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    buildToolsVersion = "36.0.0"
    ndkVersion = "28.2.13676358"

    defaultConfig {
        applicationId = branding["appId"] as String
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        resValue("string", "app_name", branding["appName"] as String)
        resValue("string", "tagline", branding["tagline"] as String)
        buildConfigField("String", "SOURCE_URL", "\"$homepage\"")
        buildConfigField("String", "PRIVACY_URL", "\"${branding["website"]}/privacy/\"")
        ndk { abiFilters += providers.gradleProperty("zuppi.abis").get().split(',') }
    }

    signingConfigs {
        if (signing != null) create("release") {
            storeFile = File(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
        resValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The models are packed already, and read from start to end.
    androidResources { noCompress += "model" }

    lint {
        warningsAsErrors = true
        // New versions appear every week; they are updated on purpose, not when a build fails.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
        // Made for phones. Chromebooks have the web version.
        disable += "ChromeOsAbiSupport"
    }

    // The recorded sentence of the desktop tests.
    sourceSets { getByName("androidTest") { assets.directories += "../../../e2e/speech" } }

    testOptions { unitTests.isReturnDefaultValues = true }
}

kotlin { compilerOptions { allWarningsAsErrors = true } }

val rustSources = files(
    fileTree(engineCrate) { include("src/**", "Cargo.toml", "Cargo.lock", "uniffi.toml", "uniffi-bindgen.rs", "rust-toolchain.toml") },
    fileTree(root.resolve("rust/vendor/tinyasr")) { include("src/**", "Cargo.toml") },
)

val generateBindings = tasks.register<GenerateBindingsTask>("generateEngineBindings") {
    sources.from(rustSources)
    crate.set(engineCrate)
}
val buildEngine = tasks.register<BuildEngineTask>("buildEngine") {
    sources.from(rustSources)
    crate.set(engineCrate)
    abis.set(providers.gradleProperty("zuppi.abis").map { it.split(',') })
    minSdk.set(android.defaultConfig.minSdk)
    ndkVersion.set(android.ndkVersion)
    ndk.set(androidComponents.sdkComponents.ndkDirectory)
    // Two compilers at once in one folder would only wait for each other.
    mustRunAfter(generateBindings)
}
val bundleModels = tasks.register<BundleModelsTask>("bundleModels") {
    registry.set(root.resolve("packages/asr/src/registry.ts"))
    names.set(listOf("silero_vad.onnx.gz", "en-es-it-pt.tzf.gz"))
    cache.set(root.resolve(".models"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.kotlin!!.addGeneratedSourceDirectory(generateBindings, GenerateBindingsTask::output)
        variant.sources.jniLibs!!.addGeneratedSourceDirectory(buildEngine, BuildEngineTask::output)
        variant.sources.assets!!.addGeneratedSourceDirectory(bundleModels, BundleModelsTask::output)
    }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    implementation(libs.activity.compose)
    implementation(libs.core.ktx)
    implementation(libs.lifecycle.compose)
    implementation(libs.coroutines.android)
    implementation(libs.jna) { artifact { type = "aar" } }

    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)

    androidTestImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.runner)
    androidTestImplementation(libs.uiautomator)
}

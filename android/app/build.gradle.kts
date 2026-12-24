import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Release signing comes from environment variables, as in the sibling apps.
// Without them the release build falls back to the debug key so it still installs.
val releaseKeystore = System.getenv("SIGNING_KEYSTORE_PATH")?.let(::file)?.takeIf { it.exists() }

android {
    namespace = "app.expanse"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.expanse"
        minSdk = 29
        targetSdk = 36
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "0.1.0"
        resValue("string", "app_name", "Простор")
    }
    signingConfigs {
        if (releaseKeystore != null) create("release") {
            storeFile = releaseKeystore
            storePassword = System.getenv("SIGNING_STORE_PASSWORD")
            keyAlias = System.getenv("SIGNING_KEY_ALIAS")
            keyPassword = System.getenv("SIGNING_KEY_PASSWORD")
        }
    }
    buildTypes {
        debug {
            // A test build never replaces (or wipes) the real app on the same phone.
            applicationIdSuffix = ".dev"
            resValue("string", "app_name", "Простор dev")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true; resValues = true }
    // The board itself is the same code as on the web, taken straight from design/.
    sourceSets["main"].assets.srcDir("../../design")
    androidResources {
        ignoreAssetsPattern = "!CONCEPT.md:!sw.js:!app.webmanifest:!.*"
        noCompress += listOf("webp", "woff2")
    }
    lint { disable += setOf("GradleDependency", "AndroidGradlePluginVersion", "SetJavaScriptEnabled") }
}

kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.webkit:webkit:1.14.0")
}

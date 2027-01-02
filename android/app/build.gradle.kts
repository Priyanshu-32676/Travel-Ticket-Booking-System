import groovy.json.JsonSlurper

plugins { id("com.android.application") version "8.13.0" }

// Name, address, colours, package and version come from brand.json in the root of the project. Nothing here has to change for a new brand.
@Suppress("UNCHECKED_CAST")
val brand = JsonSlurper().parse(rootProject.file("../brand.json")) as Map<String, Any>
@Suppress("UNCHECKED_CAST")
val shell = brand["android"] as Map<String, Any>
@Suppress("UNCHECKED_CAST")
val colours = brand["colours"] as Map<String, String>
val packageId = shell["applicationId"] as String

// The signing key is never in the repository. The build finds it through these variables, on the owner's computer or in GitHub's secrets.
val keyFile: String? = System.getenv("ANDROID_KEYSTORE_FILE")

android {
    namespace = "app.shell"
    compileSdk = 36
    defaultConfig {
        applicationId = packageId
        minSdk = 24
        targetSdk = 36
        versionCode = (shell["versionCode"] as Number).toInt()
        versionName = shell["versionName"] as String
        resValue("string", "app_name", shell["name"] as String)
        resValue("string", "launcher_name", brand["name"] as String) // under the icon there is room for one word
        resValue("string", "start_url", "https://${brand["domain"]}/?from=app")
        resValue("string", "asset_statements", "[{\\\"relation\\\": [\\\"delegate_permission/common.handle_all_urls\\\"], \\\"target\\\": {\\\"namespace\\\": \\\"web\\\", \\\"site\\\": \\\"https://${brand["domain"]}\\\"}}]")
        resValue("color", "ink", colours.getValue("ink"))
        resValue("color", "surface", colours.getValue("surface"))
        resValue("color", "icon", colours.getValue("icon"))
        manifestPlaceholders["host"] = brand["domain"] as String
    }
    signingConfigs {
        if (keyFile != null) create("upload") {
            storeFile = file(keyFile)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("upload")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint { abortOnError = true; warningsAsErrors = false; checkReleaseBuilds = true }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.6.2")
    implementation("com.google.androidbrowserhelper:locationdelegation:1.1.2")
}

// The short ways in the menu of the icon. The file has to name the package and the address, so it is written during the build.
abstract class ShortcutsTask : DefaultTask() {
    @get:Input abstract val packageId: Property<String>
    @get:Input abstract val site: Property<String>
    @get:OutputDirectory abstract val out: DirectoryProperty

    @TaskAction
    fun write() {
        val ways = listOf("find" to "/customer/ridemate/find", "offer" to "/customer/ridemate/offer", "ticket" to "/customer/bookings/new", "trips" to "/customer/bookings")
        val body = ways.joinToString("\n") { (id, path) ->
            """    <shortcut android:shortcutId="$id" android:enabled="true" android:icon="@drawable/way_$id" android:shortcutShortLabel="@string/way_$id">
        <intent android:action="android.intent.action.VIEW" android:targetPackage="${packageId.get()}" android:targetClass="com.google.androidbrowserhelper.trusted.LauncherActivity" android:data="${site.get()}$path" />
    </shortcut>"""
        }
        out.get().file("xml/shortcuts.xml").asFile.apply { parentFile.mkdirs() }
            .writeText("<shortcuts xmlns:android=\"http://schemas.android.com/apk/res/android\">\n$body\n</shortcuts>\n")
    }
}
androidComponents.onVariants { variant ->
    val task = tasks.register<ShortcutsTask>("shortcuts${variant.name.replaceFirstChar { it.uppercase() }}") {
        packageId.set(variant.applicationId)
        site.set("https://${brand["domain"]}")
    }
    variant.sources.res?.addGeneratedSourceDirectory(task, ShortcutsTask::out)
}

// A package name can never be changed after the first upload to Google Play. A signed build therefore needs the final one.
gradle.taskGraph.whenReady {
    if (keyFile != null && packageId.startsWith("com.example") && allTasks.any { it.name == "bundleRelease" || it.name == "assembleRelease" }) {
        throw GradleException("brand.json still holds the test package '$packageId'. Decide the final package name before a signed build.")
    }
}

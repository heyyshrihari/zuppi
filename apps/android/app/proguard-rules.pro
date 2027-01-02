# JNA finds these by name, from native code.
-keep class com.sun.jna.** { *; }
-keep class * implements com.sun.jna.** { *; }
-keep class com.heyyshrihari.voicetoclipboard.engine.rust.** { *; }
# Only on desktops.
-dontwarn java.awt.**

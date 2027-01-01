#!/usr/bin/env bash
# Installs the test app on the running virtual phone, opens it, follows a link and goes back. Pictures are put into shots/.
set -euo pipefail
mkdir -p shots
id=$(python3 -c "import json; print(json.load(open('brand.json'))['android']['applicationId'])")
host=$(python3 -c "import json; print(json.load(open('brand.json'))['domain'])")
adb="$ANDROID_HOME/platform-tools/adb"
shot() { "$adb" exec-out screencap -p > "shots/$1.png"; }
front() { "$adb" shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' | head -2; }
trap 'code=$?; if [ $code != 0 ]; then echo "--- virtual phone"; tail -25 emulator.log; "$adb" devices; fi' EXIT
timeout 300 "$adb" wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
"$adb" shell settings put global window_animation_scale 0
"$adb" shell input keyevent 82
# No first-run questions of Chrome, and the test app counts as belonging to the website (the real one proves it with its signing key).
echo "chrome --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=\"https://$host\"" > flags
"$adb" push flags /data/local/tmp/chrome-command-line > /dev/null
"$adb" shell am set-debug-app --persistent com.android.chrome
"$adb" shell dumpsys package com.android.chrome | grep versionName | head -1
"$adb" install -r android/app/build/outputs/apk/debug/app-debug.apk
"$adb" logcat -c
"$adb" shell monkey -p "$id" -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 3; shot 1-start
sleep 22; shot 2-home; front | tee shots/front.txt
"$adb" shell am start -a android.intent.action.VIEW -d "https://$host/ridemate" -p "$id" > /dev/null
sleep 12; shot 3-link; front
"$adb" shell input keyevent 4; sleep 4; shot 4-back; front
"$adb" shell pm list packages | grep -q "$id"
"$adb" shell dumpsys shortcut > shots/shortcuts.txt
for way in find offer ticket trips; do grep -q "id=$way" shots/shortcuts.txt || { echo "::error::The short way $way is missing in the menu of the icon"; exit 1; }; done
if "$adb" logcat -d | grep -A12 'FATAL EXCEPTION' | grep -q "$id"; then "$adb" logcat -d | grep -A25 'FATAL EXCEPTION'; echo '::error::The app crashed'; exit 1; fi
grep -qE "com.android.chrome|$id" shots/front.txt || { echo '::error::The app is not in front'; exit 1; }
"$adb" shell uiautomator dump /sdcard/view.xml > /dev/null && "$adb" exec-out cat /sdcard/view.xml | grep -oE '(text|content-desc)="[^"]{3,80}"' | sort -u | head -40

#!/usr/bin/env bash
# This separate CI job has no artifact uploads. Never modify the distributable build.
set -euo pipefail
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sudo setfacl -m "u:$(whoami):rw" /dev/kvm
image='system-images;android-35;google_apis;x86_64'
sdkmanager "emulator" "$image" >"$RUNNER_TEMP/sdk.log"
echo no | avdmanager create avd -f -n ReturnTest -k "$image" >/dev/null
emulator -avd ReturnTest -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -no-metrics >"$RUNNER_TEMP/device.log" 2>&1 &
trap 'adb emu kill || true' EXIT
mkdir "$RUNNER_TEMP/helpaura-emulator"
git archive HEAD | tar -x -C "$RUNNER_TEMP/helpaura-emulator"
cd "$RUNNER_TEMP/helpaura-emulator"
node build.mjs --email-links
node tests/android-fixture.mjs
gradle --no-daemon -p android-preview -PparallelInstall assembleDebug
timeout 170 adb wait-for-device || { tail -40 "$RUNNER_TEMP/device.log"; exit 1; }
timeout 150 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
adb shell input keyevent 82
adb install -r android-preview/build/outputs/apk/debug/*.apk
app=app.helpaura.preview.v111
wait_for(){
  for i in {1..65}; do
    if adb logcat -d -s HelpAuraTest:I | grep -Fq "$1"; then echo "PASS $1"; return; fi
    sleep 1
  done
  adb logcat -d -s HelpAuraTest:I AndroidRuntime:E | tail -40
  exit 1
}
for scenario in warm cold; do
  adb shell pm clear "$app"
  adb logcat -c
  adb shell am start -W -n "$app/app.hepaura.preview.MainActivity"
  wait_for HA_READY
  adb shell input keyevent HOME
  if [ "$scenario" = cold ]; then adb shell am force-stop "$app"; fi
  adb shell am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'in.helpaura.mobile://auth/finish?code=9de3d245-8479-4231-9549-f4df01d7a7ff'
  wait_for HA_HOME
  echo "PASS Android $scenario callback and session"
done

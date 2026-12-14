#!/usr/bin/env bash
# This separate CI job has no artifact uploads. Never modify the distributable build.
set -euo pipefail
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sudo setfacl -m "u:$(whoami):rw" /dev/kvm
image='system-images;android-35;google_apis;x86_64'
sdkmanager "emulator" "$image" >"$RUNNER_TEMP/sdk.log"
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd -f -n ReturnTest -k "$image" -p "$ANDROID_AVD_HOME/ReturnTest.avd"
# Some command-line tools write the AVD pointer in the XDG config directory.
test -s "$ANDROID_AVD_HOME/ReturnTest.avd/config.ini"
if [ ! -s "$ANDROID_AVD_HOME/ReturnTest.ini" ]; then
  printf 'avd.ini.encoding=UTF-8\npath=%s/ReturnTest.avd\ntarget=android-35\n' "$ANDROID_AVD_HOME" >"$ANDROID_AVD_HOME/ReturnTest.ini"
fi
emulator -list-avds | grep -i ReturnTest
emulator -avd ReturnTest -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader -no-metrics >"$RUNNER_TEMP/device.log" 2>&1 &
device_pid=$!
trap 'adb emu kill || true' EXIT
mkdir "$RUNNER_TEMP/helpaura-emulator"
git archive HEAD | tar -x -C "$RUNNER_TEMP/helpaura-emulator"
cd "$RUNNER_TEMP/helpaura-emulator"
node build.mjs --email-links
node tests/android-fixture.mjs
gradle --no-daemon -p android-preview -PparallelInstall assembleDebug
kill -0 "$device_pid" || { tail -40 "$RUNNER_TEMP/device.log"; exit 1; }
timeout 75 adb wait-for-device || { tail -40 "$RUNNER_TEMP/device.log"; exit 1; }
timeout 150 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
adb shell input keyevent 82
adb install -r android-preview/build/outputs/apk/debug/*.apk
app=app.helpaura.preview.v117
wait_for(){
  for i in {1..32}; do
    if adb logcat -d -s HelpAuraTest:I | grep -Fq "$1"; then echo "PASS $1"; return; fi
    sleep 1
  done
  adb logcat -d -s HelpAuraTest:I AndroidRuntime:E | tail -160
  exit 1
}
for scenario in warm cold; do
  adb shell pm clear "$app"
  adb logcat -c
  adb shell am start -W -n "$app/app.hepaura.preview.MainActivity"
  wait_for HA_READY
  adb logcat -d -s HelpAuraTest:I | grep HA_LEGACY || true
  adb shell input keyevent HOME
  if [ "$scenario" = cold ]; then adb shell am force-stop "$app"; fi
  adb shell am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'in.helpaura.mobile://auth/finish?code=9de3d245-8479-4231-9549-f4df01d7a7ff'
  wait_for HA_HOME
  echo "PASS Android $scenario callback and session"
done

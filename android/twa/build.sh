#!/usr/bin/env bash
# Builds the signed ChipIn Trusted Web Activity (.aab and .apk) from android/twa/twa-manifest.json
# with Bubblewrap CLI, headless (chipin-frontend#1177). Both jobs of
# .github/workflows/android-twa-build.yml run it: `release` with the upload key from the
# `play-release` environment, `dry-run` with a throwaway key.
#
# Usage:
#   build.sh --keystore <path> --alias <alias> --version-name <name> --version-code <n> --out <dir>
# Environment:
#   BUBBLEWRAP_KEYSTORE_PASSWORD, BUBBLEWRAP_KEY_PASSWORD  passwords, read by `bubblewrap build`
#   JAVA_HOME                                              JDK 17 (Bubblewrap accepts only 17)
#   ANDROID_HOME (or ANDROID_SDK_ROOT)                     Android SDK with cmdline-tools
#   CI                                                     set by CI runners; allows `sudo` (below)
#
# Bubblewrap CLI comes from android/twa/package.json and package-lock.json (exact 1.28.1 and a
# locked dependency tree), installed with `npm ci --ignore-scripts` into the temporary directory.
# Bubblewrap needs a `bin` (or `tools`) folder in the SDK; when the SDK has neither and the folder
# cannot be created as the current user, `sudo` creates it only when CI is set; elsewhere the script
# stops and asks for the folder to be created by hand.
#
# The Android project is generated in a temporary directory outside the repository and removed on
# exit; only the signed outputs are copied to --out. Nothing here prints a password.
set -euo pipefail

# The version pinned in package.json; checked against the installed CLI below.
BUBBLEWRAP_VERSION=1.28.1
# BUILD_TOOLS_VERSION in @bubblewrap/core 1.28.1 (src/lib/androidSdk/AndroidSdkTools.ts).
BUILD_TOOLS_VERSION=36.1.0
# compileSdkVersion and targetSdkVersion of the 1.28.1 template (template_project/app/build.gradle).
TARGET_SDK=36

die() {
    echo "::error::$*" >&2
    exit 1
}

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
manifest="$script_dir/twa-manifest.json"

keystore=''
alias_name=''
version_name=''
version_code=''
out_dir=''
while (($# > 0)); do
    case "$1" in
        --keystore) keystore=${2-} ;;
        --alias) alias_name=${2-} ;;
        --version-name) version_name=${2-} ;;
        --version-code) version_code=${2-} ;;
        --out) out_dir=${2-} ;;
        *) die "build.sh: unknown argument '$1'" ;;
    esac
    shift 2 || die "build.sh: '$1' needs a value"
done

[[ -n $keystore && -n $alias_name && -n $version_name && -n $version_code && -n $out_dir ]] ||
    die 'build.sh: --keystore, --alias, --version-name, --version-code and --out are required'
[[ -f $keystore ]] || die "build.sh: keystore file not found: $keystore"
[[ $alias_name =~ ^[A-Za-z0-9._-]+$ ]] || die 'build.sh: the key alias may hold only letters, digits, ".", "_" and "-"'
[[ $version_name =~ ^[0-9A-Za-z][0-9A-Za-z._+-]{0,49}$ ]] ||
    die "build.sh: version name '$version_name' must be 1-50 letters, digits, '.', '_', '+' or '-'"
# Play accepts a versionCode from 1 to 2100000000.
if ! [[ $version_code =~ ^[1-9][0-9]{0,9}$ ]] || ((version_code > 2100000000)); then
    die "build.sh: version code '$version_code' must be an integer from 1 to 2100000000"
fi

# Bubblewrap passes the passwords to apksigner and jarsigner wrapped in double quotes through a
# shell, so a quote, `$`, backtick or backslash would break signing (or run as shell syntax).
unsafe='["$`\\]'
for name in BUBBLEWRAP_KEYSTORE_PASSWORD BUBBLEWRAP_KEY_PASSWORD; do
    value=${!name-}
    [[ -n $value ]] || die "build.sh: $name is not set"
    ((${#value} >= 6)) || die "build.sh: $name is shorter than 6 characters"
    if [[ $value =~ $unsafe || $value == *$'\n'* ]]; then
        die "build.sh: $name contains a double quote, \$, backtick, backslash or newline; use letters and digits"
    fi
done

java_home=${JAVA_HOME-}
[[ -n $java_home && -f "$java_home/release" ]] || die 'build.sh: JAVA_HOME must point to a JDK 17'
grep -q 'JAVA_VERSION="17\.' "$java_home/release" || die "build.sh: JAVA_HOME ($java_home) is not JDK 17; Bubblewrap requires 17"

sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT-}}
[[ -n $sdk && -d $sdk ]] || die 'build.sh: ANDROID_HOME must point to the Android SDK'
sdkmanager="$sdk/cmdline-tools/latest/bin/sdkmanager"
if [[ ! -x $sdkmanager ]]; then
    sdkmanager=$(command -v sdkmanager) || die "build.sh: sdkmanager not found under $sdk/cmdline-tools/latest/bin or on PATH"
fi

# Bubblewrap (AndroidSdkTools.validatePath) accepts an SDK only when it has a `tools` or `bin`
# folder; a cmdline-tools-only SDK has neither, so point `bin` at cmdline-tools.
if [[ ! -e "$sdk/tools" && ! -e "$sdk/bin" ]]; then
    if ! ln -s "$(dirname "$sdkmanager")" "$sdk/bin" 2>/dev/null; then
        [[ -n ${CI-} ]] ||
            die "build.sh: cannot create $sdk/bin; run: ln -s \"$(dirname "$sdkmanager")\" \"$sdk/bin\" (sudo is used only when CI is set)"
        sudo ln -s "$(dirname "$sdkmanager")" "$sdk/bin"
    fi
fi

echo 'Installing Android build-tools and platform (licences accepted non-interactively)'
(yes || true) | "$sdkmanager" --licenses >/dev/null
"$sdkmanager" --install "build-tools;$BUILD_TOOLS_VERSION" "platforms;android-$TARGET_SDK" >/dev/null

keystore=$(cd "$(dirname "$keystore")" && pwd)/$(basename "$keystore")
[[ $keystore != *'"'* ]] || die 'build.sh: the keystore path must not contain a double quote'
mkdir -p "$out_dir"
out_dir=$(cd "$out_dir" && pwd)

work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/chipin-twa.XXXXXX")
trap 'rm -rf "$work"' EXIT
# The CLI and the generated project live in separate folders, so the project folder holds only
# what Bubblewrap generates.
cli_dir="$work/cli"
project="$work/project"
mkdir -p "$cli_dir" "$project"

echo "Installing Bubblewrap CLI $BUBBLEWRAP_VERSION from package-lock.json"
cp "$script_dir/package.json" "$script_dir/package-lock.json" "$cli_dir/"
# No package in the locked tree has an install script (no `hasInstallScript` in the lockfile).
(cd "$cli_dir" && npm ci --ignore-scripts --no-audit --no-fund >/dev/null)
bubblewrap="$cli_dir/node_modules/.bin/bubblewrap"
[[ -x $bubblewrap ]] || die "build.sh: npm ci did not install $bubblewrap"
installed=$(node -p 'require(process.argv[1]).version' "$cli_dir/node_modules/@bubblewrap/cli/package.json")
[[ $installed == "$BUBBLEWRAP_VERSION" ]] ||
    die "build.sh: installed Bubblewrap CLI $installed, expected $BUBBLEWRAP_VERSION (android/twa/package-lock.json)"

# A copy of the committed manifest with this build's key and version; the committed file keeps its
# placeholder signing path and version.
# shellcheck disable=SC2016 # JavaScript template literal, not shell.
node -e '
const fs = require("node:fs");
const [source, target, keystore, alias, versionName, versionCode] = process.argv.slice(1);
const manifest = JSON.parse(fs.readFileSync(source, "utf8"));
manifest.signingKey = { path: keystore, alias };
manifest.appVersion = versionName;
manifest.appVersionCode = Number(versionCode);
fs.writeFileSync(target, `${JSON.stringify(manifest, null, 2)}\n`);
' "$manifest" "$project/twa-manifest.json" "$keystore" "$alias_name" "$version_name" "$version_code"

# Without a config file the CLI asks for the JDK and SDK paths; `--config` points it at this one.
config="$work/bubblewrap-config.json"
node -e '
const fs = require("node:fs");
const [target, jdkPath, androidSdkPath] = process.argv.slice(1);
fs.writeFileSync(target, JSON.stringify({ jdkPath, androidSdkPath }));
' "$config" "$java_home" "$sdk"

cd "$project"

# `update` removes and regenerates the Android project from twa-manifest.json and writes
# manifest-checksum.txt, so `build` finds an up-to-date project and does not prompt.
# stdin is closed: any unexpected prompt fails instead of waiting for the job timeout.
"$bubblewrap" update --skipVersionUpgrade --config "$config" </dev/null

grep -Eq "^[[:space:]]*targetSdkVersion[[:space:]]+$TARGET_SDK([^0-9]|$)" app/build.gradle ||
    die "build.sh: the generated app/build.gradle does not target SDK $TARGET_SDK"
grep -Eq "^[[:space:]]*compileSdkVersion[[:space:]]+$TARGET_SDK([^0-9]|$)" app/build.gradle ||
    die "build.sh: the generated app/build.gradle does not compile against SDK $TARGET_SDK"
# The version from the arguments, not a default or an auto-incremented one.
grep -Eq "^[[:space:]]*versionCode[[:space:]]+$version_code([^0-9]|$)" app/build.gradle ||
    die "build.sh: the generated app/build.gradle does not have versionCode $version_code"
# version_name holds only [0-9A-Za-z._+-]; escape the two regex characters among them.
version_name_re=${version_name//./\\.}
version_name_re=${version_name_re//+/\\+}
grep -Eq "^[[:space:]]*versionName[[:space:]]+[\"']${version_name_re}[\"'][[:space:]]*$" app/build.gradle ||
    die "build.sh: the generated app/build.gradle does not have versionName \"$version_name\""
echo "Generated project targets SDK $TARGET_SDK, version $version_name ($version_code)"

"$bubblewrap" build --config "$config" </dev/null

[[ -f app-release-bundle.aab && -f app-release-signed.apk ]] || die 'build.sh: Bubblewrap did not produce app-release-bundle.aab and app-release-signed.apk'
# jarsigner exits 0 for an unsigned file too, so read its verdict.
aab_check=$("$java_home/bin/jarsigner" -verify app-release-bundle.aab) || die 'build.sh: jarsigner -verify failed on the .aab'
[[ $aab_check == *'jar verified.'* ]] || die 'build.sh: the .aab is not signed'
"$sdk/build-tools/$BUILD_TOOLS_VERSION/apksigner" verify app-release-signed.apk || die 'build.sh: the .apk signature does not verify'

base="chipin-$version_name-$version_code"
cp app-release-bundle.aab "$out_dir/$base.aab"
cp app-release-signed.apk "$out_dir/$base.apk"
echo "Built $out_dir/$base.aab and $out_dir/$base.apk"

# macOS Engine Provisioning

This guide prepares the two engine pairs Tenuki Zero needs for verified local play and analysis: standard 19x19 Leela Zero and a 9x9 build of the same engine.

## 1. Install the 19x19 Engine

```bash
brew install leela-zero cmake
```

Homebrew installs the standard executable at `/opt/homebrew/bin/leelaz` on Apple Silicon Macs. In Tenuki Zero Settings, select that executable as the **19x19 Leela Zero executable**.

Use a readable 19x19 Leela Zero network as the matching weights file. Keep weights outside the repository, such as under `~/Library/Application Support/Tenuki/networks`.

## 2. Build the 9x9 Engine

Leela Zero defines its board size at compile time, so a standard 19x19 binary cannot load a 9x9 network. Build a dedicated 9x9 binary from the official `v0.17` source:

```bash
workdir="$(mktemp -d /tmp/tenuki-leelaz.XXXXXX)"
git clone --recurse-submodules --branch v0.17 https://github.com/leela-zero/leela-zero.git "$workdir/source"

perl -0pi -e 's/static constexpr auto BOARD_SIZE = 19;/static constexpr auto BOARD_SIZE = 9;/' "$workdir/source/src/config.h"
perl -0pi -e 's/set\(CMAKE_CXX_STANDARD 14\)/set(CMAKE_CXX_STANDARD 17)/' "$workdir/source/CMakeLists.txt"

cmake -S "$workdir/source" -B "$workdir/build" \
  -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_PREFIX_PATH="$(brew --prefix)" \
  -DCMAKE_CXX_FLAGS=-D_LIBCPP_ENABLE_CXX17_REMOVED_UNARY_BINARY_FUNCTION
cmake --build "$workdir/build" --target leelaz --parallel 8
cmake --install "$workdir/build" --prefix "$HOME/Library/Application Support/Tenuki/engines/leela-zero-9x9"
```

In Settings, select `$HOME/Library/Application Support/Tenuki/engines/leela-zero-9x9/bin/leelaz` as the **9x9 Leela Zero executable**.

## 3. Add Matching 9x9 Weights

Choose a 9x9 Leela Zero-compatible network in Settings. The setup validated for this project uses `9x9-20-128.txt.gz` from the [LazyBaduk 0.6 release](https://github.com/inclement/LazyBaduk/releases/tag/0.6). Store it outside the checkout and select it as the **9x9 network weights** file.

## 4. Verify from Tenuki Zero

1. Open **Settings** and confirm all four paths are present.
2. Leave **Backend** set to **CPU stable** for the first run.
3. Select **Connect engine**. The status should report a ready 19x19 engine.
4. Start a 9x9 game and make a move. Tenuki Zero should switch to the dedicated 9x9 pair before generating its reply.
5. Select **Analyze** on either 9x9 or 19x19 to confirm live candidates are arriving.

## Notes

- GTP play works with older compatible Leela Zero binaries. Live candidate analysis requires the `lz-analyze` extension.
- The application reports a clear configuration error rather than starting a mismatched executable or network.
- A 13x13 engine requires an equivalent 13x13 build and matching network; Tenuki Zero continues to offer local 13x13 study without one.

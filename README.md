# Corrupt Music

**A self-hosted Discord DJ that lets the room shape the next track.** Pick an energy curve, take turns requesting music, and vote to lift the energy or bring it down. Run independent sessions across Discord servers from one local collection.

[Setup](#run-your-own-bot) · [Docker and server settings](docs/hosting.md) · [Radio plugins](docs/plugins.md) · [Español](docs/es.md) · [Releases](https://github.com/corruptguy/Corrupt-Music/releases)

![Corrupt Music player showing a fictional set, radio curve and queue](docs/dashboard.png)

## Try the player in a minute

Install [Node.js](https://nodejs.org/) 24.17+ and run this from the repository root. The preview needs no Discord account, token, music files or package installation.

```sh
node src/preview.js
```

Open [the local preview](http://127.0.0.1:8787/), switch between the two demo servers and try adding a track from the library. The preview runs the real scheduler with fictional tracks and a silent clock. Close it with Ctrl+C before starting the live dashboard on the same port. For an eight-track terminal simulation, run `node src/demo.js`.

## How the room picks the music

**Choose a curve.** Each eight-track cycle sets a target energy between 0 and 100.

| Radio mode | Curve | Feel |
| --- | --- | --- |
| Build | ▂▃▅▆█▆▅▃ | Start low, rise to a peak, then cool down |
| Late | ▄▃▃▃▄▃▂▂ | Keep things mellow |
| Rush | ▆▇█▇▆▇█▇ | Stay near the top |
| Orbit | ▃▅▇▅▃▅▇▅ | Two peaks from the included JSON plugin |

**Vote once per track.** Change your vote any time before the transition. If the next target is 35 and everyone presses **Lift**, the target rises to 65. A split vote cancels out. Half the previous adjustment carries into the following pick. Votes from listeners who leave are dropped.

**Share the queue.** Requests take priority over radio. The listener who has waited longest since their last turn gets the next pick, with newcomers going first in arrival order. The DJ chooses the closest energy match from that listener's requests and gives a small preference to a change of artist. Radio avoids up to 12 recently played tracks when there are alternatives. A one-track library repeats in radio mode.

**Hear the transition.** The player adjusts gain from estimated loudness and crossfades for up to 2.4 seconds using equal-power curves. The incoming track takes over the controls as the fade starts. The recap shows the energy history, votes, skips and last ten tracks.

## Run your own bot

For Docker, skip step 1. Follow steps 2 and 3 to prepare your bot and music, then use [the Compose guide](docs/hosting.md#docker-compose) in place of `pnpm start`.

### 1. Install

Use [Node.js](https://nodejs.org/) 24.17 or newer and pnpm 11.25.0. From the project folder, run the following commands.

```sh
npm install --global pnpm@11.25.0
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
```

Skip the first line if you have pnpm already. The install includes FFmpeg on supported platforms. You can set `FFMPEG_PATH` to your own executable. The voice client uses [@discordjs/voice](https://discord.js.org/docs/packages/voice/main) with DAVE support.

### 2. Connect Discord

1. Create an app named **Corrupt Music** in the [Discord Developer Portal](https://discord.com/developers/applications). Follow [Discord's bot setup guide](https://docs.discord.com/developers/quick-start/getting-started) for the bot token and installation link.
2. Under **Installation**, enable **Guild Install** with the `bot` and `applications.commands` scopes. Grant **View Channels**, **Send Messages**, **Embed Links**, **Connect** and **Speak**. If you start sets inside threads, add **Send Messages in Threads**. Install on a server you manage.
3. Leave the interactions endpoint blank. The bot uses Discord's gateway with Guilds and Guild Voice States. It joins self-deafened and requires no privileged intents.
4. Enable Developer Mode in Discord under **User Settings → Advanced**. Right-click your server and select **Copy Server ID**.
5. Copy `.env.example` to `.env` and edit it locally. On Windows you can use `Copy-Item .env.example .env`. Keep the token private.

```dotenv
DISCORD_TOKEN=your_bot_token
GUILD_ID=your_server_id
```

### 3. Add tracks and go live

Place trusted audio you have permission to play directly inside `music/`. Supported formats are MP3, WAV, FLAC, M4A, OGG, Opus and AAC. Choose filenames that you are happy to show server members. Subfolders and symlinks are ignored.

```text
music/
  [20] Example Artist - Static Bloom.flac
  Example Artist - Surface Tension.mp3
  [90] Another Artist - High Voltage.wav
```

On startup, FFmpeg analyzes each new file. Energy is a rough estimate from brightness, loudness and attack frequency. Override it with an optional `[0]` through `[100]` filename prefix. Use `Artist - Title` to enable artist spacing. Restart after adding files. The first scan can take a while.

```sh
pnpm start
```

Wait for the ready message. Join a regular voice channel and type **`/radio mode:build`** in a text channel. Press **Lift** or **Mellow** and watch the predicted pick change. Use **`/play`** to search your library.

## Dashboard and server settings

- **Live player** — set `DASHBOARD_PORT=8787` in `.env` and restart. Open the private URL printed by the bot. Anyone with that URL and access to the local port can control every configured server. Keep it out of screenshots and issue reports.
- **Multiple servers** — install the bot in each server and set `GUILD_IDS` to a comma-separated list of IDs. Each has its own host, queue, votes and recap. All share the same searchable music library.
- **Languages** — set `BOT_LANGUAGE=es` for Spanish or `en` for English. The web player has its own language switch.
- **Custom radio** — add a [JSON plugin](docs/plugins.md) and restart to register it in both the player and `/radio`.

## Controls

| Command | Who | Action |
| --- | --- | --- |
| `/play track` | Listener | Start a request set or add a track. Five pending per person, 50 total. |
| `/radio mode` | Starter or host | Start or change radio. Choose Off to finish pending requests and leave. |
| `/now` | Listener | Get a fresh copy of the controls. |
| `/queue` | Listener | See the predicted pick and pending requests in arrival order. |
| `/withdraw` | Listener | Remove your latest pending request. |
| `/skip` | Listener | Vote to skip. A strict majority of human listeners is required. |
| `/pause`, `/resume`, `/stop` | Host | Control playback or end the set. |
| `/recap` | Server member | Show the live set or last completed set. |

The first listener to start a set hosts it. Server managers in the same voice channel can also use host controls. If the host leaves, another listener takes over. The bot leaves after 30 seconds alone. A server runs one session at a time.

## Privacy and troubleshooting

- The library and analysis cache stay on the host. Track names appear in autocomplete, and the shared player shows requests. Session state lives in memory. Discord messages, including the final recap, remain in the text channel until deleted.
- **Missing commands** — check the server ID, installation scopes and startup log. Registration runs after the library scan.
- **No sound** — check channel permission overrides and server mute, then confirm the host network allows outbound Discord voice traffic. Run `pnpm test` to check local audio processing.
- **No playable tracks** — check FFmpeg and file formats. Silent files and clips shorter than one second are skipped.
- Keep `.env`, `.corrupt/` and your music out of Git. If a token is exposed, reset it in the Developer Portal.

## Open source

[MIT license](LICENSE) for the project code. Third-party dependencies retain their own licenses. The repository contains no music or bundled decoder binaries. See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and the source layout.

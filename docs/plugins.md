# Radio plugins

A plugin adds an energy curve to the Discord `/radio` menu and the local dashboard. Each number is a target for one track. A value near 0 favors quiet material. A value near 100 favors high energy.

Create `plugins/tide.json` with this example, then restart the bot.

```json
{
  "id": "tide",
  "name": "Tide",
  "curve": [18, 32, 58, 76, 48, 30]
}
```

Select **Tide** in the dashboard or use `/radio mode:tide`. The curve repeats after six tracks. Listener votes can shift each target, and requests still take priority. Switching modes keeps the current track count, so switching mid-set may start partway along the new curve.

- Choose a unique ID of 1–20 lowercase letters, digits and hyphens, starting with a letter. Built-in modes and `off` are reserved.
- Use a nonempty display name of at most 40 characters.
- Provide 2–32 whole numbers in the range 0–100.
- Install up to 21 plugin files, including [Orbit](../plugins/orbit.json). This leaves four menu slots for Build, Late, Rush and Off.

The loader reads regular JSON files only. A malformed plugin stops startup so a partial set of modes cannot be registered. Move that file outside the folder and restart to restore service. No executable hooks are supported.

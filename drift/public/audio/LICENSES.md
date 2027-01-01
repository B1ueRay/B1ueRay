# Audio licences

Every audio file in `public/audio/` is derived from real recordings released under
**CC0 1.0 (public domain dedication)** — https://creativecommons.org/publicdomain/zero/1.0/ .
CC0 allows copying, modification and redistribution, including in a commercial game, with no
attribution required. Authors are credited below anyway, for provenance.

No CC-BY-NC, "personal use", CC-BY-SA or ripped game audio is used.

## Files

| File | What is inside | Source recording | Author | Licence |
|---|---|---|---|---|
| `engines/i4.mp3` | 4-cylinder set: 7 on-load loops 2000–7250 rpm (dyno pull), 6 overrun loops 6300–1500 rpm (lift/coast-down on the dyno) | [DynoJet Scion FR-S](https://freesound.org/people/dezoris/sounds/183654/) (FA20 flat-4, NA) | dezoris | CC0 1.0 |
| `engines/i4.mp3` | idle loop, 867 rpm | [subaru impreza start up-idle-launch limiter.wav](https://freesound.org/people/t33kno/sounds/369797/) (EJ flat-4) | t33kno | CC0 1.0 |
| `engines/i6.mp3` | 6-cylinder set: 4 on-load loops 2500–4050 rpm and 3 overrun loops 3000–4000 rpm (three dyno pulls and lifts) | [Import car revs on Chassis Dyno with Turbo.wav](https://freesound.org/people/editboy23/sounds/496171/) (inline-6 turbo: cam-order comb at firing/6 in the spectrum) | editboy23 | CC0 1.0 |
| `engines/i6.mp3` | idle loop, 757 rpm | [BMW 320 (1988) engine](https://freesound.org/people/ninebilly/sounds/173005/) (M20 inline-6) | ninebilly | CC0 1.0 |
| `engines/v8.mp3` | V8 set: idle 979 rpm, top of a free rev 3990 rpm, 4 overrun loops 3900–1500 rpm | [mustang 7.wav](https://freesound.org/people/VacekH/sounds/205510/) (Mustang GT500 start, idle, rev) | VacekH | CC0 1.0 |
| `engines/v8.mp3` | on-load loop 1775 rpm (steady cruise, approach) | [mustang 1.wav](https://freesound.org/people/VacekH/sounds/205504/) (Mustang GT500 pass-by) | VacekH | CC0 1.0 |
| `engines/v8.mp3` | on-load loop 6478 rpm (high rpm under load) | [Holden V8 supercharged (951 hp) dyno run-up](https://freesound.org/people/Ears68/sounds/177184/) | Ears68 | CC0 1.0 |
| `engines/tyres.mp3` | tyre squeal loop, 1.4 s | [Screeching tires 1](https://bigsoundbank.com/screeching-tires-1-s2368.html) | Dorian Clair (BigSoundBank) | CC0 1.0 |

## Where the audio was taken from

The original hosts (freesound.org, bigsoundbank.com) were not reachable from the build
environment, so the recordings were taken from two public GitHub mirrors that redistribute them
with the original page, author and licence of every clip:

- https://github.com/theworker02/car-engine-sound-library (commit `e8f9d456`), `catalog.json` / `CREDITS.md`:
  FR-S, Impreza, dyno "import car" (I6), both Mustang GT500 takes, tyre squeal. The Freesound clips
  there are decoded from Freesound's public HQ MP3 previews.
- https://github.com/Jxstrr0/350Chev (commit `f3b50f77`), `sounds/CREDITS.md`: the already steady
  loops `i6_idle.mp3` (BMW 320) and `v8xsc_hi.mp3` (Holden) — each file there keeps the licence of
  its source, CC0 for both.

**Before a commercial release** re-open the eight source pages above and confirm the CC0 label is
still shown (Freesound licences cannot be changed retroactively for a downloaded copy, but it is
cheap to keep screenshots with the build).

## What was changed

`scripts/audio/build_engine_samples.py` (reproducible): the engine's rpm is tracked on the
spectrogram, the audio is time-warped so the engine holds exactly one rpm, a whole number of
engine cycles is cut and crossfaded into a seamless loop, high-passed at 28 Hz, normalised to
−17 dBFS RMS, written twice back to back and encoded as mono 128 kbps MP3 (one file per engine
family). The tyre squeal is a steady 1.4 s section looped with an equal-power crossfade.

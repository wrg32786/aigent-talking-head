"""Find other occurrences of the selected audible action in licensed footage.
In: selected source interval and either the same source or a related candidate.
Out: source times inside distinct active intervals with matching spectral content.
"""
import json
import subprocess
import sys

import numpy as np


def spectrum(file, origin, length):
    try:
        audio = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(origin), '-i', file,
                                '-t', str(length), '-vn', '-ac', '1', '-ar', '8000',
                                '-f', 'f32le', '-'], stdout=subprocess.PIPE,
                               stderr=subprocess.DEVNULL, timeout=8, check=True).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    raw = np.frombuffer(audio, np.float32)
    if raw.size < 8000:
        return None
    frames = raw[:raw.size//800*800].reshape(-1, 800) * np.hanning(800)
    power = np.abs(np.fft.rfft(frames))**2
    edges = [20, 35, 55, 80, 110, 145, 180, 225, 280, 365]
    bands = np.log1p(np.stack([power[:, l:r].sum(axis=1) for l,r in zip(edges,edges[1:])], axis=1))
    return np.maximum(0, bands - np.median(bands, axis=0))


def candidates(file, start, duration, seconds, other=None):
    origin = max(0, start-22)
    bands = spectrum(file, origin, min(45, seconds-origin))
    if bands is None or duration < .3:
        return []
    i, length = round((start-origin)*10), max(3, round(duration*10))
    sample = bands[i:i+length]
    if len(sample) != length:
        return []
    profile = sample.mean(0)
    strength = np.linalg.norm(profile)
    if strength < 2:
        return []
    if other:
        bands, origin = spectrum(other, 0, 90), 0
        if bands is None:
            return []
    groups = []
    for j in range(len(bands)-length+1):
        v = bands[j:j+length].mean(0)
        amplitude = np.linalg.norm(v)
        similarity = (profile @ v) / (strength * amplitude + 1e-8)
        if (not other and abs(j-i)<length) or amplitude<.65*strength or similarity<.67:
            continue
        if not groups or j-groups[-1][-1][0]>2:
            groups.append([])
        groups[-1].append((j, similarity))
    result = []
    for group in groups:
        score = max(s for _,s in group)
        if len(group)>=3 and score>=.84:
            # Choose a window within the sustained action, away from its release.
            result.append((score, origin+group[round((len(group)-1)*.4)][0]/10))
    return [t for _, t in sorted(result, reverse=True)[:3]]


if __name__ == '__main__':
    print(json.dumps(candidates(sys.argv[1], float(sys.argv[3]), float(sys.argv[4]),
                                float(sys.argv[3])+45, other=sys.argv[2])))

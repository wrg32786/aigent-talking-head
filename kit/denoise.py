# denoise.py: a take with cleaner sound (reel --clean-audio): DeepFilterNet3 on a cloud CPU takes the room noise out
# (kit/cloud/modal_denoise.py, through the bridge). The take itself is never written to.
#   python kit/denoise.py <take> <clean dir>
# In:  the take, STUDIO_CLOUD=modal for the cloud
# Out: <clean dir>/<name>-<key>.mkv, the key from the take's full path, size and mtime, so another take with the same name,
#      or this take changed, never gets this file: the take's picture as it was (copied) and its sound cleaned, 48 kHz PCM
#      with exactly the sound's samples, starting where the take's sound starts, so picture and sound stay in step. Kept
#      and reused while the take is the same. Prints one JSON line {cleaned, file, reused, samples, seconds, offset}.
#      Without the cloud, on any failure, or a take over MAX_S: nothing written, a note, exit 3 (the reel keeps the take).
import hashlib, json, os, shutil, subprocess, sys, tempfile, wave

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
SR = 48000
MAX_S = 600   # shortcut: the cleaned sound comes back as one answer (115 MB for 10 min stereo, about the size of the matte's answers, which pass); stream it through the Volume when longer takes need cleaning


def start(take, entry):
    v = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', entry, '-of', 'csv=p=0', take],
                       capture_output=True, text=True, check=True).stdout
    try:
        return float(v.strip().split(',')[0])
    except ValueError:
        return 0.0


def main():
    take, clean_dir = sys.argv[1], sys.argv[2]
    st = os.stat(take)
    key = hashlib.sha256(f'{os.path.abspath(take)}|{st.st_size}|{st.st_mtime_ns}'.encode()).hexdigest()[:12]
    out = os.path.join(clean_dir, os.path.splitext(os.path.basename(take))[0] + f'-{key}.mkv')
    if os.path.abspath(take) == os.path.abspath(out):
        raise SystemExit('denoise.py: the output must be a new file; the take is never written to')
    if os.path.exists(out):
        print(json.dumps({'cleaned': True, 'file': out, 'reused': True}), flush=True)
        return
    work = tempfile.mkdtemp(prefix='denoise-')
    try:
        wav, clean = os.path.join(work, 'sound.wav'), os.path.join(work, 'clean.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', take, '-vn', '-ar', str(SR), '-c:a', 'pcm_s16le', wav], check=True)
        # the WAV starts at 0, but the take's sound can start after its picture (AAC priming, a phone's offset): put it back there
        offset = max(0.0, start(take, 'stream=start_time') - start(take, 'format=start_time'))
        with wave.open(wav) as w:
            n, ch = w.getnframes(), w.getnchannels()
        try:
            if n > MAX_S * SR:
                raise RuntimeError(f'the take is {n / SR:.0f} s; the cloud cleans up to {MAX_S} s')
            from cloud import cloud_env
            prov = cloud_env.provider()
            if not prov:
                raise RuntimeError('no cloud (STUDIO_CLOUD=modal)')
            job = os.path.join(work, 'job'); os.makedirs(job)
            json.dump({'wav': wav}, open(os.path.join(job, 'job.json'), 'w', encoding='utf-8'))
            got = prov.run('denoise', job, timeout=1800)['file']
            with wave.open(got) as w:
                if (w.getnframes(), w.getnchannels(), w.getframerate()) != (n, ch, SR):
                    raise RuntimeError(f'the cleaned sound has {w.getnframes()} samples x {w.getnchannels()}, not {n} x {ch}')
            shutil.copyfile(got, clean)
        except Exception as e:   # nothing written: the reel keeps the take as it was
            print(f'note: the take\'s sound stays as it was ({str(e)[:200]})', file=sys.stderr, flush=True)
            sys.exit(3)
        os.makedirs(clean_dir, exist_ok=True)
        tmp = out + '.tmp.mkv'   # renamed when whole
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', take, '-itsoffset', f'{offset:.6f}', '-i', clean, '-map', '0:v?', '-map', '1:a',
                        '-c:v', 'copy', '-c:a', 'pcm_s16le', tmp], check=True)
        os.replace(tmp, out)
        print(json.dumps({'cleaned': True, 'file': out, 'reused': False, 'samples': n, 'seconds': round(n / SR, 4), 'offset': round(offset, 6)}), flush=True)
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    main()

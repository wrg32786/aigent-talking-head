# denoise.py: a take with cleaner sound (reel --clean-audio, cut.json "cleanAudio"): DeepFilterNet3 on a cloud CPU takes the
# room noise out (kit/cloud/modal_denoise.py, through the bridge). The take itself is never written to.
#   python kit/denoise.py <take> <out.mkv>
# In:  the take, STUDIO_CLOUD=modal for the cloud
# Out: <out.mkv>: the take's picture as it was (copied) and its sound cleaned, 48 kHz PCM with exactly the sound's samples, so
#      picture and sound stay in step. Without the cloud, or on any failure, the sound as it was (48 kHz PCM) and a note.
#      Prints one JSON line {cleaned, samples, seconds}.
import json, os, shutil, subprocess, sys, tempfile, wave

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
SR = 48000


def main():
    take, out = sys.argv[1], sys.argv[2]
    if os.path.abspath(take) == os.path.abspath(out):
        raise SystemExit('denoise.py: the output must be a new file; the take is never written to')
    work = tempfile.mkdtemp(prefix='denoise-')
    try:
        wav, clean = os.path.join(work, 'sound.wav'), os.path.join(work, 'clean.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', take, '-vn', '-ar', str(SR), '-c:a', 'pcm_s16le', wav], check=True)
        with wave.open(wav) as w:
            n, ch = w.getnframes(), w.getnchannels()
        cleaned = False
        try:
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
            shutil.copyfile(got, clean); cleaned = True
        except Exception as e:   # the take as it was: the reel goes on
            print(f'note: the take\'s sound stays as it was ({str(e)[:200]})', file=sys.stderr, flush=True)
            shutil.copyfile(wav, clean)
        tmp = out + '.tmp.mkv'   # renamed when whole
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', take, '-i', clean, '-map', '0:v?', '-map', '1:a', '-c:v', 'copy', '-c:a', 'pcm_s16le', tmp], check=True)
        os.replace(tmp, out)
        print(json.dumps({'cleaned': cleaned, 'samples': n, 'seconds': round(n / SR, 4)}), flush=True)
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    main()

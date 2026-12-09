import subprocess, sys, os
OV = sys.argv[2] if len(sys.argv) > 2 else '.'
CRF = os.environ.get('CRF', '18')
ABR = os.environ.get('ABR', '192k')
SRC = 'src1/raw01.mp4'
SEG = [(30.3, 31.8, 1), (1.5, 2.75, 1), (2.75, 3.25, .5), (3.25, 3.5, 1), (4.0, 6.4, 1.6), (15.85, 16.5, 1), (16.5, 17.0, .4), (17.0, 17.6, 1), (24.8, 25.05, 1), (25.05, 25.95, .6), (25.95, 26.5, 1), (31.8, 35.0, 1)]
CROP = "crop=720:1280:0:177,scale=1080:1920:flags=lanczos,setsar=1"
f = []; L = []
for i, (a, b, sp) in enumerate(SEG):
    f.append(f"[0:v]trim={a}:{b},setpts=(PTS-STARTPTS)/{sp},fps=30,{CROP}[s{i}]"); L.append(f"[s{i}]")
f.append("".join(L) + f"concat=n={len(SEG)}:v=1:a=0,unsharp=5:5:0.5[g]")
f.append("[g][1:v]overlay=0:0:shortest=1[h]")
f.append(f"[0:v]trim=34.9:35.0,setpts=PTS-STARTPTS,{CROP},boxblur=14:1,eq=brightness=-0.32:saturation=1.1,fps=30,trim=end_frame=1,tpad=stop_mode=clone:stop=80[eb]")
f.append("[eb][2:v]overlay=0:0:shortest=1,fade=t=in:st=0:d=0.15:color=white[ec]")
f.append("[h][ec]concat=n=2:v=1:a=0,format=yuv420p[v]")
cmd = ['ffmpeg', '-v', 'error', '-y', '-i', SRC, '-loop', '1', '-i', OV + '/ov_bug.png', '-loop', '1', '-i', OV + '/ov_end.png', '-i', 'v2/music4.wav',
       '-filter_complex', ';'.join(f), '-map', '[v]', '-map', '3:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-profile:v', 'high', '-r', '30',
       '-af', 'loudnorm=I=-14:TP=-2:LRA=11,alimiter=limit=0.8:level=false', '-c:a', 'aac', '-b:a', ABR, '-ar', '48000', '-movflags', '+faststart', '-t', '16.2', sys.argv[1]]
subprocess.run(cmd, check=True)

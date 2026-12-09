import subprocess, sys, os
OV = sys.argv[2] if len(sys.argv) > 2 else '.'
CRF = os.environ.get('CRF', '18')
ABR = os.environ.get('ABR', '192k')
SRC = 'src/raw02.mp4'
# (src_start, src_end, speed, zoom, focus_x, focus_y)
SEG = [(6.0, 8.0, 1, 1.35, 380, 740), (10.9, 12.4, 1, 1.15, 380, 700), (16.1, 17.6, 1, 1.3, 380, 740), (13.2, 14.7, 1, 1.15, 360, 680),
       (20.4, 21.9, 1, 1.3, 380, 740), (21.9, 23.5, 2, 1.0, 360, 760), (24.0, 26.4, 2, 1.0, 360, 760), (26.4, 28.9, 1, 1.25, 380, 740)]
X0, Y0, BW, BH = 0, 190, 720, 1140
f = []; labels = []
for i, (a, b, sp, z, fx, fy) in enumerate(SEG):
    w = round(BW / z / 2) * 2; h = round(BH / z / 2) * 2
    x = min(max(fx - w // 2, X0), X0 + BW - w); y = min(max(fy - h // 2, Y0), Y0 + BH - h)
    # gentle push-in: drift 1.5% over the segment by cropping slightly tighter via scale+crop
    f.append(f"[0:v]trim={a}:{b},setpts=(PTS-STARTPTS)/{sp},fps=30,crop={w}:{h}:{x}:{y},scale=1080:1710:flags=lanczos,setsar=1[s{i}]")
    labels.append(f"[s{i}]")
f.append("".join(labels) + f"concat=n={len(SEG)}:v=1:a=0,unsharp=5:5:0.6[g]")
f.append("[g]pad=1080:1920:0:210:color=black[gp]")
f.append("[gp][1:v]overlay=0:0:shortest=1[h1]")
f.append("[h1][2:v]overlay=0:0:enable='lt(t,1.9)':shortest=1[h2]")
# end card: blurred last real frame + overlay
f.append(f"[0:v]trim=28.9:29.0,setpts=PTS-STARTPTS,crop={BW}:{BH+190}:0:120,scale=1080:1920,boxblur=24:2,eq=brightness=-0.18:saturation=1.15,loop=loop=90:size=1:start=0,fps=30,setsar=1[eb]")
f.append("[eb][3:v]overlay=0:0:shortest=1,fade=t=in:st=0:d=0.2:color=white[ec]")
f.append("[h2][ec]concat=n=2:v=1:a=0,format=yuv420p[v]")
cmd = ['ffmpeg', '-v', 'error', '-y', '-i', SRC, '-loop', '1', '-i', OV + '/ov_header.png', '-loop', '1', '-i', OV + '/ov_hook.png', '-loop', '1', '-i', OV + '/ov_end.png', '-i', 'music3.wav',
       '-filter_complex', ';'.join(f).replace('[1:v]', '[1:v]').replace("[h1][2:v]", "[h1][2:v]"), '-map', '[v]', '-map', '4:a',
       '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-profile:v', 'high', '-r', '30', '-af', 'loudnorm=I=-14:TP=-2:LRA=11,alimiter=limit=0.8:level=false', '-c:a', 'aac', '-b:a', ABR, '-ar', '48000',
       '-movflags', '+faststart', '-t', '15.5', sys.argv[1]]
subprocess.run(cmd, check=True)

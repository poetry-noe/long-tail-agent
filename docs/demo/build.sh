#!/bin/bash
set -e
cd /tmp/lta-video
F=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
OUT=/home/hatch/workspace/superteam/long-tail-agent/docs/demo/demo-video-PROVISIONAL.mp4

# title card (4s)
ffmpeg -y -v error -f lavfi -i "color=c=0x0f172a:s=1280x720:r=15:d=4" -vf \
"drawtext=fontfile=$F:text='Long Tail Agent':fontsize=72:fontcolor=white:x=(w-text_w)/2:y=230,\
drawtext=fontfile=$F:text='Solana token due diligence':fontsize=34:fontcolor=white:x=(w-text_w)/2:y=340,\
drawtext=fontfile=$F:text='Paste a mint. Get a verdict backed by evidence.':fontsize=28:fontcolor=white:x=(w-text_w)/2:y=410,\
drawtext=fontfile=$F:text='PROVISIONAL DRAFT - final cut needs a re-record from the main session':fontsize=22:fontcolor=0xFACC15:x=(w-text_w)/2:y=520,\
drawtext=fontfile=$F:text='CoinGecko x Solana Long Tail Hackathon - Superteam Earn':fontsize=22:fontcolor=white:x=(w-text_w)/2:y=560" \
-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p seg0_title.mp4

# clip 1 + caption
ffmpeg -y -v error -i clip1_type.mp4 -vf \
"drawtext=fontfile=$F:textfile=cap1.txt:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=h-70" \
-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 15 seg1.mp4

# clip 2 + two caption lines
ffmpeg -y -v error -i clip2_verdict.mp4 -vf \
"drawtext=fontfile=$F:textfile=cap2a.txt:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=h-112,\
drawtext=fontfile=$F:textfile=cap2b.txt:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=h-70" \
-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 15 seg2.mp4

# clip 3 + caption
ffmpeg -y -v error -i clip3_evidence.mp4 -vf \
"drawtext=fontfile=$F:textfile=cap3.txt:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=h-70" \
-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 15 seg3.mp4

# clip 4 + caption
ffmpeg -y -v error -i clip4_backtest.mp4 -vf \
"drawtext=fontfile=$F:textfile=cap4.txt:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=h-70" \
-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 15 seg4.mp4

# outro card (5s)
ffmpeg -y -v error -f lavfi -i "color=c=0x0f172a:s=1280x720:r=15:d=5" -vf \
"drawtext=fontfile=$F:text='Long Tail Agent':fontsize=64:fontcolor=white:x=(w-text_w)/2:y=240,\
drawtext=fontfile=$F:text='Paste a mint. Get a verdict backed by evidence.':fontsize=30:fontcolor=white:x=(w-text_w)/2:y=350,\
drawtext=fontfile=$F:text='Backtest: 12/13 correct (92 percent) - HAWK flagged EXTREME':fontsize=26:fontcolor=white:x=(w-text_w)/2:y=430,\
drawtext=fontfile=$F:text='PROVISIONAL DRAFT - re-record from the main session for the final video':fontsize=22:fontcolor=0xFACC15:x=(w-text_w)/2:y=520,\
drawtext=fontfile=$F:text='superteam.fun/earn/t/poetrynoe':fontsize=24:fontcolor=white:x=(w-text_w)/2:y=560" \
-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p seg5_outro.mp4

printf "file 'seg0_title.mp4'\nfile 'seg1.mp4'\nfile 'seg2.mp4'\nfile 'seg3.mp4'\nfile 'seg4.mp4'\nfile 'seg5_outro.mp4'\n" > concat.txt
ffmpeg -y -v error -f concat -safe 0 -i concat.txt -c copy "$OUT"
echo "BUILT: $OUT"
ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT"

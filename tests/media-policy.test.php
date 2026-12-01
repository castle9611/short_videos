<?php
require __DIR__.'/../server/media.php';
foreach ([
    'https://249dc788.ydycdn.cn:58001/video.mp4'=>true,
    'https://249dc788.ydycdn.cn/video.mp4'=>true,
    'https://v5.douyinvod.com/video.mp4'=>true,
    'https://249dc788.ydycdn.cn:58002/video.mp4'=>false,
    'http://249dc788.ydycdn.cn:58001/video.mp4'=>false,
    'https://ydycdn.cn.evil.example:58001/video.mp4'=>false,
    'https://evil.example:58001/video.mp4'=>false,
    'https://v5.douyinvod.com:58001/video.mp4'=>false,
    'https://user:password@249dc788.ydycdn.cn:58001/video.mp4'=>false,
    'https://127.0.0.1:58001/video.mp4'=>false,
] as $url=>$expected) {
    if (mediaAllowed($url)!==$expected) throw new RuntimeException('Unexpected CDN policy: '.$url);
}
echo "PASS: Douyin cold CDN and exact HTTPS port, without accepting unrelated hosts or ports\n";

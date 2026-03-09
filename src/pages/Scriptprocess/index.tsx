import {
  Download,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import Recorder from "../../utils/Recorder/index";

interface AudioItem {
  id: string;
  name: string;
  wavBlob: Blob;
  url: string;
  duration: number;
}

export default function ScriptProcess() {
  const recorderRef = useRef<Recorder | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioList, setAudioList] = useState<AudioItem[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRefs = useRef<{ [key: string]: HTMLAudioElement }>({});
  const timerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null); // 画布元素引用（音频可视化）
  const heightsRef = useRef<number[]>(Array(31).fill(4)); // 音频可视化高度数组
  const animationFrameRef = useRef<number | null>(null); // 动画帧ID引用

  useEffect(() => {
    const recorder = new Recorder({
      sampleBits: 16,
      sampleRate: 16000,
      numChannels: 1,
    });
    recorderRef.current = recorder;

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      Object.values(audioRefs.current).forEach((audio: HTMLAudioElement) => {
        audio.pause();
        audio.src = "";
      });
    };
  }, []);

  // 更新音量可视化函数
  const updateVolume = () => {
    // 实时获取音频大小数据
    let dataArray = recorderRef.current.getRecordByteFrequencyData(); //频域数据可视化

    // 计算目标高度数组
    const targetHeights = [];
    const binsToUse = 40;
    const step = Math.max(1, Math.floor(binsToUse / 16));

    for (let i = 0; i < 16; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) {
        sum += dataArray[i * step + j];
      }
      const avg = sum / step;
      // 使用余弦乘数创建自然曲线（中间高，边缘低）
      const edgeMultiplier = Math.cos(((i / 15) * Math.PI) / 2);
      const height = 4 + (avg / 255) * 60 * edgeMultiplier;
      targetHeights.push(height);
    }

    // 将16个高度镜像成对称的31个柱形
    const fullTargets = [
      ...targetHeights.slice(1).reverse(),
      targetHeights[0],
      ...targetHeights.slice(1),
    ];

    // 获取画布上下文并绘制可视化效果
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        // 清空画布
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // 设置柱状图参数
        const barWidth = 4;
        const gap = 4;
        const totalWidth = 31 * barWidth + 30 * gap;
        const startX = (canvas.width - totalWidth) / 2;
        const centerY = canvas.height / 2;

        // 创建渐变色
        const gradient = ctx.createLinearGradient(
          startX,
          0,
          startX + totalWidth,
          0,
        );
        gradient.addColorStop(0, "#818cf8"); // indigo-400
        gradient.addColorStop(0.5, "#c084fc"); // purple-400
        gradient.addColorStop(1, "#818cf8");
        ctx.fillStyle = gradient;

        // 绘制柱状图
        for (let i = 0; i < 31; i++) {
          // 平滑插值（缓动）以实现流畅动画
          heightsRef.current[i] +=
            (fullTargets[i] - heightsRef.current[i]) * 0.2;
          const h = heightsRef.current[i];

          ctx.beginPath();
          ctx.roundRect(
            startX + i * (barWidth + gap),
            centerY - h / 2,
            barWidth,
            h,
            barWidth / 2,
          );
          ctx.fill();
        }
      }
    }

    // 请求下一帧动画
    animationFrameRef.current = requestAnimationFrame(updateVolume);
  };

  const startRecording = async () => {
    if (!recorderRef.current) return;

    try {
      // 先设置状态，确保 updateVolume 中的递归调用可以开始
      setIsRecording(true);
      setIsPaused(false);
      setRecordingTime(0);

      await recorderRef.current.start();

      // 开始可视化
      updateVolume();

      timerRef.current = window.setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } catch (error) {
      console.error("Failed to start recording:", error);
      // 如果启动失败，需要重置状态
      setIsRecording(false);
      setIsPaused(false);
      alert("无法访问麦克风，请确保已授予权限");
    }
  };

  const pauseRecording = useCallback(() => {
    if (!recorderRef.current || !isRecording) return;

    // 停止可视化动画
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (isPaused) {
      // 恢复录音
      recorderRef.current.resume();
      setIsPaused(false);
      timerRef.current = window.setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
      // 恢复后重新开始可视化动画
      updateVolume();
    } else {
      // 暂停录音
      recorderRef.current.pause();
      setIsPaused(true);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [isRecording, isPaused]);

  const stopRecording = useCallback(() => {
    if (!recorderRef.current || !isRecording) return;

    // 停止可视化动画
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    recorderRef.current.stop();
    setIsRecording(false);
    setIsPaused(false);

    const wavData = recorderRef.current.getWAV();
    const wavBlob = new Blob([wavData], { type: "audio/wav" });
    const url = URL.createObjectURL(wavBlob);
    const duration = recordingTime;

    const newAudio: AudioItem = {
      id: Date.now().toString(),
      name: `录音 ${audioList.length + 1}`,
      wavBlob,
      url,
      duration,
    };

    setAudioList((prev) => [...prev, newAudio]);
    setRecordingTime(0);
  }, [isRecording, recordingTime, audioList.length]);

  const playAudio = useCallback(
    (audioItem: AudioItem) => {
      if (playingId === audioItem.id) {
        const audio = audioRefs.current[audioItem.id];
        if (audio) {
          audio.pause();
          audio.currentTime = 0;
        }
        setPlayingId(null);
        return;
      }

      Object.values(audioRefs.current).forEach((audio: HTMLAudioElement) => {
        audio.pause();
        audio.currentTime = 0;
      });

      const audio = audioRefs.current[audioItem.id];
      if (audio) {
        audio.play();
        setPlayingId(audioItem.id);

        audio.onended = () => {
          setPlayingId(null);
        };
      }
    },
    [playingId],
  );

  const downloadWAV = useCallback((audioItem: AudioItem) => {
    const link = document.createElement("a");
    link.href = audioItem.url;
    link.download = `${audioItem.name}.wav`;
    link.click();
  }, []);

  const downloadMP3 = useCallback((audioItem: AudioItem) => {
    alert(
      "MP3转换需要额外的编码库，当前仅支持WAV格式下载。如需MP3，请使用在线转换工具。",
    );
  }, []);

  const deleteAudio = useCallback((id: string) => {
    setAudioList((prev) => {
      const item = prev.find((a) => a.id === id);
      if (item) {
        URL.revokeObjectURL(item.url);
      }
      if (audioRefs.current[id]) {
        delete audioRefs.current[id];
      }
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div className="h-full w-full flex flex-col bg-gray-50 font-sans">
      {/* 头部标题 */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <h1 className="text-xl font-semibold text-gray-800">录音处理</h1>
        <p className="text-sm text-gray-500 mt-1">
          点击麦克风开始录音，录音结束后可播放和下载
        </p>
      </div>

      {/* 录音控制区 */}
      <div className="bg-white border-b border-gray-200 p-6">
        <div className="flex flex-col items-center gap-4">
          {/* 录音时间显示 */}
          <div className="text-3xl font-mono text-gray-700">
            {formatTime(recordingTime)}
          </div>
          {/* 风格波形可视化 */}
          <div
            className={`  flex items-center justify-center pointer-events-none transition-opacity duration-300 ${isRecording ? "opacity-100" : "opacity-0"}`}
          >
            <canvas ref={canvasRef} width={300} height={100} />
          </div>
          {/* 录音状态指示 */}
          <div className="flex items-center gap-2">
            <AnimatePresence>
              {isRecording && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  className="flex items-center gap-2"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isPaused ? "bg-yellow-500" : "bg-red-500 animate-pulse"
                    }`}
                  />
                  <span className="text-sm text-gray-600">
                    {isPaused ? "已暂停" : "录音中"}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 录音控制按钮 */}
          <div className="flex items-center gap-4">
            {!isRecording ? (
              <button
                onClick={startRecording}
                className="flex items-center justify-center w-16 h-16 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:scale-105"
              >
                <Mic className="w-8 h-8" />
              </button>
            ) : (
              <>
                <button
                  onClick={pauseRecording}
                  className="flex items-center justify-center w-12 h-12 rounded-full bg-yellow-500 hover:bg-yellow-600 text-white shadow-lg transition-all duration-300"
                >
                  {isPaused ? (
                    <Mic className="w-5 h-5" />
                  ) : (
                    <Pause className="w-5 h-5" />
                  )}
                </button>
                <button
                  onClick={stopRecording}
                  className="flex items-center justify-center w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/30 transition-all duration-300"
                >
                  <Square className="w-8 h-8 fill-current" />
                </button>
              </>
            )}
          </div>

          <p className="text-sm text-gray-500">
            {!isRecording
              ? "点击麦克风开始录音"
              : isPaused
                ? "点击继续录音，点击方形停止"
                : "点击暂停录音，点击方形停止"}
          </p>
        </div>
      </div>

      {/* 录音列表 */}
      <div className="flex-1 overflow-y-auto p-6">
        {audioList.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-gray-400">
            <Volume2 className="w-12 h-12 opacity-20 mb-4" />
            <p>暂无录音记录</p>
          </div>
        ) : (
          <div className="space-y-3">
            {audioList.map((item) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-lg border border-gray-200 p-4 flex items-center gap-4"
              >
                {/* 播放按钮 */}
                <button
                  onClick={() => playAudio(item)}
                  className={`flex items-center justify-center w-10 h-10 rounded-full transition-all ${
                    playingId === item.id
                      ? "bg-indigo-600 text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-indigo-100 hover:text-indigo-600"
                  }`}
                >
                  {playingId === item.id ? (
                    <Pause className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5" />
                  )}
                </button>

                {/* 音频信息 */}
                <div className="flex-1">
                  <h3 className="font-medium text-gray-800">{item.name}</h3>
                  <p className="text-sm text-gray-500">
                    时长: {formatTime(item.duration)} | 格式: WAV
                  </p>
                </div>

                {/* 播放进度条（仅播放时显示） */}
                {playingId === item.id && (
                  <div className="w-24 h-1 bg-gray-200 rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-indigo-600"
                      initial={{ width: "0%" }}
                      animate={{ width: "100%" }}
                      transition={{ duration: item.duration, ease: "linear" }}
                    />
                  </div>
                )}

                {/* 下载按钮组 */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => downloadWAV(item)}
                    className="flex items-center gap-1 px-3 py-1.5 text-sm bg-indigo-50 text-indigo-600 rounded-md hover:bg-indigo-100 transition-colors"
                    title="下载WAV"
                  >
                    <Download className="w-4 h-4" />
                    WAV
                  </button>
                  <button
                    onClick={() => downloadMP3(item)}
                    className="flex items-center gap-1 px-3 py-1.5 text-sm bg-gray-50 text-gray-600 rounded-md hover:bg-gray-100 transition-colors"
                    title="下载MP3（需转换）"
                  >
                    <Download className="w-4 h-4" />
                    MP3
                  </button>
                </div>

                {/* 删除按钮 */}
                <button
                  onClick={() => deleteAudio(item.id)}
                  className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                  title="删除"
                >
                  <Trash2 className="w-5 h-5" />
                </button>

                {/* 隐藏的audio元素 */}
                <audio
                  ref={(el) => {
                    if (el) {
                      audioRefs.current[item.id] = el;
                    }
                  }}
                  src={item.url}
                />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

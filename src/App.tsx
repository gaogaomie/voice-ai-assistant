import { Bot, Mic, Play, Square, User, Volume2 } from "lucide-react"; // 图标组件
import { AnimatePresence, motion } from "motion/react"; // 动画效果库
import { useEffect, useRef, useState } from "react"; // React 核心库

// 定义消息类型接口
type Message = {
  id: string; // 消息唯一标识符
  role: "user" | "assistant"; // 消息角色：用户或助手
  text: string; // 消息内容
};

// 初始化语音识别API，兼容不同浏览器
const SpeechRecognition =
  window.SpeechRecognition || (window as any).webkitSpeechRecognition;

// 主组件定义
export default function App() {
  // 定义组件状态
  const [messages, setMessages] = useState<Message[]>([]); // 存储聊天消息列表
  const [isRecording, setIsRecording] = useState(false); // 记录是否正在录音
  const [transcript, setTranscript] = useState(""); // 存储语音识别的文本
  const [isSpeaking, setIsSpeaking] = useState(false); // 记录是否正在播放语音

  // 定义组件引用
  const recognitionRef = useRef<any>(null); // 语音识别实例引用
  const canvasRef = useRef<HTMLCanvasElement>(null); // 画布元素引用（音频可视化）
  const heightsRef = useRef<number[]>(Array(31).fill(4)); // 音频可视化高度数组
  const audioContextRef = useRef<AudioContext | null>(null); // 音频上下文引用
  const analyserRef = useRef<AnalyserNode | null>(null); // 音频分析器引用
  const streamRef = useRef<MediaStream | null>(null); // 音频流引用
  const animationFrameRef = useRef<number | null>(null); // 动画帧ID引用
  const messagesEndRef = useRef<HTMLDivElement>(null); // 消息列表底部引用（用于滚动定位）
  const finalTranscriptRef = useRef(""); // 最终转录文本引用

  // 初始化语音识别功能
  useEffect(() => {
    if (SpeechRecognition) {
      // 创建语音识别实例
      const recognition = new SpeechRecognition();
      recognition.continuous = true; // 连续识别
      recognition.interimResults = true; // 返回中间结果
      recognition.lang = "zh-CN"; // 设置语言为中文

      // 处理识别结果事件
      recognition.onresult = (event: any) => {
        let interimTranscript = ""; // 临时转录文本
        let finalTranscript = ""; // 最终转录文本

        // 遍历识别结果，区分最终结果和临时结果
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }

        // 如果有最终结果，追加到最终转录文本中
        if (finalTranscript) {
          finalTranscriptRef.current += finalTranscript;
        }

        // 更新显示的转录文本
        setTranscript(finalTranscriptRef.current + interimTranscript);
      };

      // 错误处理
      recognition.onerror = (event: any) => {
        console.error("语音识别错误", event.error);
        stopRecording(); // 出错时停止录音
      };

      // 识别结束处理
      recognition.onend = () => {
        // 如果自动结束，可以在这里处理
        // 目前依赖手动停止或错误处理
      };

      recognitionRef.current = recognition;
    } else {
      console.warn("此浏览器不支持语音识别 API。");
    }

    // 清理函数：在组件卸载时停止识别和音频上下文
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      stopAudioContext();
    };
  }, []);

  // 当消息变化时自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, transcript]);

  // 启动音频可视化功能
  const startAudioContext = async () => {
    try {
      // 获取麦克风权限并创建音频流
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // 创建音频上下文和分析器
      const audioContext = new (
        window.AudioContext || (window as any).webkitAudioContext
      )();
      audioContextRef.current = audioContext;
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);

      // 初始化数据数组
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      // 更新音量可视化函数
      const updateVolume = () => {
        analyser.getByteFrequencyData(dataArray);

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

      updateVolume();
    } catch (err) {
      console.error("访问麦克风进行可视化时出错:", err);
    }
  };

  // 停止音频上下文和可视化
  const stopAudioContext = () => {
    // 取消动画帧
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    // 停止所有媒体轨道
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }

    // 关闭音频上下文
    if (audioContextRef.current) {
      audioContextRef.current.close();
    }

    // 重置高度数组并清空画布
    heightsRef.current = Array(31).fill(4);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  // 开始录音
  const startRecording = () => {
    if (!recognitionRef.current) {
      alert("您的浏览器不支持语音识别 API。请尝试使用 Chrome 或 Edge 浏览器。");
      return;
    }

    // 停止任何正在进行的语音合成
    window.speechSynthesis.cancel();
    setIsSpeaking(false);

    // 重置转录文本
    finalTranscriptRef.current = "";
    setTranscript("");
    setIsRecording(true);

    try {
      recognitionRef.current.start();
    } catch (e) {
      // 处理已经启动的情况
      console.error(e);
    }

    startAudioContext(); // 启动音频可视化
  };

  // 停止录音
  const stopRecording = () => {
    setIsRecording(false);
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    stopAudioContext(); // 停止音频可视化

    // 处理转录文本
    const finalContent = finalTranscriptRef.current || transcript;
    if (finalContent.trim()) {
      handleSend(finalContent.trim()); // 发送消息
    }
    setTranscript("");
    finalTranscriptRef.current = "";
  };

  // 发送消息
  const handleSend = (text: string) => {
    // 创建用户消息对象
    const newUserMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      text,
    };
    // 添加到消息列表
    setMessages((prev) => [...prev, newUserMessage]);

    // 模拟LLM延迟和响应
    setTimeout(() => {
      const replyText = generateSimulatedReply(text); // 生成模拟回复
      // 创建助手消息对象
      const newAssistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        text: replyText,
      };
      // 添加到消息列表
      setMessages((prev) => [...prev, newAssistantMessage]);
      speakText(replyText); // 播放回复
    }, 1500);
  };

  // 生成模拟回复
  const generateSimulatedReply = (userText: string) => {
    // 定义回复模板数组
    const replies = [
      "我明白了，这是一个很有趣的观点。",
      "好的，我已经记录下您的需求。",
      "关于这个问题，我认为可以从多个角度来分析。",
      "没问题，我会帮您处理的。",
      "这听起来是个不错的想法！",
      "您可以再详细说明一下吗？",
    ];

    // 根据用户输入的内容返回特定回复
    if (userText.includes("你好"))
      return "你好！很高兴为您服务。请问有什么我可以帮您的？";
    if (userText.includes("天气")) return "今天天气不错，适合出门走走。";
    if (userText.includes("名字"))
      return "我是一个由 React 和 Web Speech API 构建的虚拟助手。";
    if (userText.includes("再见")) return "再见！祝您有美好的一天。";

    // 默认返回随机回复
    return replies[Math.floor(Math.random() * replies.length)];
  };

  // 播放文本
  const speakText = (text: string) => {
    if (!window.speechSynthesis) return;

    window.speechSynthesis.cancel(); // 取消之前的语音

    // 创建新的语音合成对象
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN"; // 设置语言为中文
    utterance.rate = 1.0; // 设置语速
    utterance.pitch = 1.0; // 设置音调

    // 设置语音播放事件处理器
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    // 播放语音
    window.speechSynthesis.speak(utterance);
  };

  // 切换录音状态
  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col items-center justify-center  font-sans">
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-xl overflow-hidden flex flex-col h-screen border border-zinc-100">
        <div className="bg-zinc-900 text-white p-6 flex items-center justify-between shrink-0">
          <div>
            <h1 className="text-xl font-medium tracking-tight">语音智能助手</h1>
            <p className="text-zinc-400 text-sm mt-1">基于 Web Speech API</p>
          </div>
          <div className="flex items-center gap-2 h-8">
            <AnimatePresence>
              {isSpeaking && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="flex items-center gap-2 text-emerald-400 text-sm font-medium bg-emerald-400/10 px-3 py-1.5 rounded-full"
                >
                  <Volume2 className="w-4 h-4 animate-pulse" />
                  正在播放
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-zinc-50/50">
          {messages.length === 0 && !transcript && (
            <div className="h-full flex flex-col items-center justify-center text-zinc-400 space-y-4">
              <Bot className="w-12 h-12 opacity-20" />
              <p>点击下方按钮开始语音对话</p>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-4 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    msg.role === "user"
                      ? "bg-indigo-100 text-indigo-600"
                      : "bg-zinc-200 text-zinc-600"
                  }`}
                >
                  {msg.role === "user" ? (
                    <User className="w-5 h-5" />
                  ) : (
                    <Bot className="w-5 h-5" />
                  )}
                </div>
                <div
                  className={`max-w-[75%] px-5 py-3.5 rounded-2xl text-[15px] leading-relaxed ${
                    msg.role === "user"
                      ? "bg-indigo-600 text-white rounded-tr-sm shadow-sm shadow-indigo-200"
                      : "bg-white text-zinc-800 rounded-tl-sm shadow-sm border border-zinc-100 group relative"
                  }`}
                >
                  {msg.text}
                  {msg.role === "assistant" && (
                    <button
                      onClick={() => speakText(msg.text)}
                      className="absolute -right-10 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-indigo-500 transition-colors opacity-0 group-hover:opacity-100"
                      title="播放"
                    >
                      <Play className="w-8 h-8" />
                    </button>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          <div ref={messagesEndRef} className="h-4" />
        </div>

        {/* 控制区域 */}
        <div className="p-8 bg-white border-t border-zinc-100 flex flex-col items-center justify-center shrink-0 relative overflow-hidden min-h-80">
          {/* 临时转录文本显示 */}
          <div className="absolute top-4 left-0 right-0 px-8 text-center h-12 flex items-center justify-center">
            <AnimatePresence>
              {transcript && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="text-zinc-600 font-medium text-lg truncate max-w-full"
                >
                  {transcript}
                  <span className="inline-block w-1.5 h-5 ml-1 bg-indigo-500 animate-pulse align-middle" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 风格波形可视化 */}
          <div
            className={`  flex items-center justify-center pointer-events-none transition-opacity duration-300 ${isRecording ? "opacity-100" : "opacity-0"}`}
          >
            <canvas ref={canvasRef} width={300} height={100} />
          </div>

          <button
            onClick={toggleRecording}
            className={`relative z-10 flex items-center justify-center w-16 h-16 rounded-full shadow-lg transition-all duration-300 mt-8 ${
              isRecording
                ? "bg-red-500 hover:bg-red-600 text-white shadow-red-500/30 scale-110"
                : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/30 hover:scale-105"
            }`}
          >
            {isRecording ? (
              <Square className="w-8 h-8 fill-current" />
            ) : (
              <Mic className="w-8 h-8" />
            )}
          </button>

          <p className="mt-6 text-sm font-medium text-zinc-500 relative z-10">
            {isRecording ? "正在聆听... 点击结束" : "点击开始说话"}
          </p>
        </div>
      </div>
    </div>
  );
}

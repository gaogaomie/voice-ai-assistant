import * as lamejs from "lamejs";
import { Download, Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const workletCode = `
class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 4096;
    this.buffer = new Float32Array(this.bufferSize);
    this.bytesWritten = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input && input.length > 0) {
      const channelData = input[0]; // Mono recording
      for (let i = 0; i < channelData.length; i++) {
        this.buffer[this.bytesWritten++] = channelData[i];
        if (this.bytesWritten >= this.bufferSize) {
          this.port.postMessage(this.buffer);
          this.buffer = new Float32Array(this.bufferSize);
          this.bytesWritten = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('recorder-processor', RecorderProcessor);
`;

export default function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [format, setFormat] = useState<"wav" | "mp3">("wav");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);

  useEffect(() => {
    return () => {
      stopRecording();
    };
  }, []);

  const startRecording = async () => {
    try {
      setError(null);
      setAudioUrl(null);
      chunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const audioContext = new (
        window.AudioContext || (window as any).webkitAudioContext
      )();
      audioContextRef.current = audioContext;

      const blob = new Blob([workletCode], { type: "application/javascript" });
      const blobUrl = URL.createObjectURL(blob);

      await audioContext.audioWorklet.addModule(blobUrl);

      const sourceNode = audioContext.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(
        audioContext,
        "recorder-processor",
      );
      workletNodeRef.current = workletNode;

      workletNode.port.onmessage = (e) => {
        chunksRef.current.push(new Float32Array(e.data));
      };

      sourceNode.connect(workletNode);
      workletNode.connect(audioContext.destination);

      setIsRecording(true);
    } catch (err: any) {
      console.error("Error starting recording:", err);
      setError(err.message || "Failed to access microphone.");
    }
  };

  const stopRecording = async () => {
    if (!isRecording) return;

    setIsRecording(false);

    if (workletNodeRef.current) {
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (audioContextRef.current) {
      const sampleRate = audioContextRef.current.sampleRate;
      await audioContextRef.current.close();
      audioContextRef.current = null;

      processAudio(sampleRate);
    }
  };

  const processAudio = (sampleRate: number) => {
    if (chunksRef.current.length === 0) return;

    const totalLength = chunksRef.current.reduce(
      (acc, val) => acc + val.length,
      0,
    );
    const flattenedArray = new Float32Array(totalLength);
    let offset = 0;
    for (let i = 0; i < chunksRef.current.length; i++) {
      flattenedArray.set(chunksRef.current[i], offset);
      offset += chunksRef.current[i].length;
    }

    let blob: Blob;
    if (format === "wav") {
      blob = encodeWAV(flattenedArray, sampleRate);
    } else {
      blob = encodeMP3(flattenedArray, sampleRate);
    }

    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
  };

  const encodeWAV = (samples: Float32Array, sampleRate: number): Blob => {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    const writeString = (view: DataView, offset: number, string: string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    };

    writeString(view, 0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeString(view, 8, "WAVE");
    writeString(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, "data");
    view.setUint32(40, samples.length * 2, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
      let s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    return new Blob([view], { type: "audio/wav" });
  };

  const encodeMP3 = (samples: Float32Array, sampleRate: number): Blob => {
    const mp3encoder = new lamejs.Mp3Encoder(1, sampleRate, 128); // Mono, 128kbps
    const mp3Data: Int8Array[] = [];

    const sampleBlockSize = 1152;
    const intSamples = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      let s = Math.max(-1, Math.min(1, samples[i]));
      intSamples[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }

    for (let i = 0; i < intSamples.length; i += sampleBlockSize) {
      const sampleChunk = intSamples.subarray(i, i + sampleBlockSize);
      const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
      if (mp3buf.length > 0) {
        mp3Data.push(mp3buf);
      }
    }

    const mp3buf = mp3encoder.flush();
    if (mp3buf.length > 0) {
      mp3Data.push(mp3buf);
    }

    return new Blob(mp3Data, { type: "audio/mp3" });
  };

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4 font-sans text-zinc-900">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-8 space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            Audio Recorder
          </h1>
          <p className="text-zinc-500">
            Record from your microphone using AudioWorklet
          </p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm border border-red-100">
            {error}
          </div>
        )}

        <div className="space-y-6">
          <div className="flex items-center justify-center space-x-4">
            <label className="flex items-center space-x-2 text-sm font-medium text-zinc-700">
              <input
                type="radio"
                value="wav"
                checked={format === "wav"}
                onChange={() => setFormat("wav")}
                disabled={isRecording}
                className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 border-zinc-300"
              />
              <span>WAV</span>
            </label>
            <label className="flex items-center space-x-2 text-sm font-medium text-zinc-700">
              <input
                type="radio"
                value="mp3"
                checked={format === "mp3"}
                onChange={() => setFormat("mp3")}
                disabled={isRecording}
                className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 border-zinc-300"
              />
              <span>MP3</span>
            </label>
          </div>

          <div className="flex justify-center">
            <button
              onClick={isRecording ? stopRecording : startRecording}
              className={`relative group flex items-center justify-center w-24 h-24 rounded-full transition-all duration-300 ${
                isRecording
                  ? "bg-red-100 text-red-600 hover:bg-red-200"
                  : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg hover:shadow-xl"
              }`}
            >
              {isRecording && (
                <span className="absolute inset-0 rounded-full border-4 border-red-500 opacity-20 animate-ping"></span>
              )}
              {isRecording ? (
                <Square className="w-8 h-8 fill-current" />
              ) : (
                <Mic className="w-10 h-10" />
              )}
            </button>
          </div>

          <div className="text-center h-6">
            {isRecording && (
              <span className="text-red-500 font-medium animate-pulse flex items-center justify-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-500"></span>
                Recording...
              </span>
            )}
          </div>
        </div>

        {audioUrl && !isRecording && (
          <div className="pt-6 border-t border-zinc-100 space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h3 className="text-sm font-medium text-zinc-700">Playback</h3>
            <audio src={audioUrl} controls className="w-full" />
            <div className="flex justify-center">
              <a
                href={audioUrl}
                download={`recording.${format}`}
                className="inline-flex items-center space-x-2 px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg text-sm font-medium transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download {format.toUpperCase()}</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

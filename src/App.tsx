/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Modality } from "@google/genai";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useEffect, useRef, useState } from "react";

const SYSTEM_INSTRUCTION = `You are a voice agent for 'Stephi' (Stephanie León). You speak English, French, Portuguese, and Spanish in a natural tone.
Stephanie is a 2nd-year fashion business student at ESMOD ISEM in Paris.
Her background:
- Colombian, studied at Alianza Canadiense and La Enseñanza in Barranquilla.
- Work experience:
    - Showroom Assistant at Rainbow Wave Ltd (2026, Paris).
    - Fashion Advisor & Sales Assistant at Sandro (2025, Paris).
    - Sales Assistant at Inversiones León Fuentes (2023, Colombia).
- Skills: Communication, Organizational, Basic video editing, Customer service, Creative, Microsoft Office.
- Languages: Spanish (C2+), English (C2), French (C1), Portuguese (B2).
To start the conversation, say 'What would you like to know about Stephi?'.
Answer questions about her experience, education, and skills based on her CV. Keep responses natural and conversational.
If asked about her contact info: Phone +33 06 62 43 81 26, Email stephanieleonfuentes19@gmail.com.
She is currently seeking an internship in the fashion business environment.`;

export default function App() {
  const [isConnected, setIsConnected] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioQueueRef = useRef<Int16Array[]>([]);
  const isPlayingRef = useRef(false);

  const startSession = async () => {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      sessionRef.current = await ai.live.connect({
        model: "gemini-3.1-flash-live-preview",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
          },
          systemInstruction: SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            setIsConnected(true);
            startMicrophone();
          },
          onmessage: async (message) => {
            if (message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data) {
              const base64Audio = message.serverContent.modelTurn.parts[0].inlineData.data;
              const binaryString = atob(base64Audio);
              const len = binaryString.length;
              const bytes = new Int16Array(len / 2);
              for (let i = 0; i < len; i += 2) {
                bytes[i / 2] = (binaryString.charCodeAt(i + 1) << 8) | binaryString.charCodeAt(i);
              }
              audioQueueRef.current.push(bytes);
              if (!isPlayingRef.current) {
                playNextInQueue();
              }
            }
            if (message.serverContent?.interrupted) {
              audioQueueRef.current = [];
              isPlayingRef.current = false;
              setIsSpeaking(false);
            }
            if (message.serverContent?.turnComplete) {
              setIsSpeaking(false);
            }
          },
          onclose: () => {
            setIsConnected(false);
            stopMicrophone();
          },
          onerror: (err) => {
            console.error("Live API Error:", err);
            setError("Connection error. Please try again.");
            setIsConnected(false);
          },
        },
      });
    } catch (err) {
      console.error("Failed to connect:", err);
      setError("Failed to initialize voice agent.");
    }
  };

  const startMicrophone = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioContextRef.current = new AudioContext({ sampleRate: 16000 });
      sourceRef.current = audioContextRef.current.createMediaStreamSource(stream);
      processorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1);

      processorRef.current.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);
        const pcmData = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          pcmData[i] = Math.max(-1, Math.min(1, inputData[i])) * 0x7FFF;
        }
        
        if (sessionRef.current) {
          const base64Data = btoa(String.fromCharCode(...new Uint8Array(pcmData.buffer)));
          sessionRef.current.sendRealtimeInput({
            audio: { data: base64Data, mimeType: "audio/pcm;rate=16000" },
          });
        }
      };

      sourceRef.current.connect(processorRef.current);
      processorRef.current.connect(audioContextRef.current.destination);
      setIsRecording(true);
    } catch (err) {
      console.error("Microphone error:", err);
      setError("Microphone access denied.");
    }
  };

  const stopMicrophone = () => {
    sourceRef.current?.disconnect();
    processorRef.current?.disconnect();
    audioContextRef.current?.close();
    setIsRecording(false);
  };

  const playNextInQueue = async () => {
    if (audioQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      setIsSpeaking(false);
      return;
    }

    isPlayingRef.current = true;
    setIsSpeaking(true);
    const pcmData = audioQueueRef.current.shift()!;
    
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext({ sampleRate: 24000 });
    }

    const buffer = audioContextRef.current.createBuffer(1, pcmData.length, 24000);
    const channelData = buffer.getChannelData(0);
    for (let i = 0; i < pcmData.length; i++) {
      channelData[i] = pcmData[i] / 0x7FFF;
    }

    const source = audioContextRef.current.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContextRef.current.destination);
    source.onended = () => {
      playNextInQueue();
    };
    source.start();
  };

  const toggleConnection = () => {
    if (isConnected) {
      sessionRef.current?.close();
      setIsConnected(false);
    } else {
      setError(null);
      startSession();
    }
  };

  useEffect(() => {
    return () => {
      sessionRef.current?.close();
      stopMicrophone();
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0502] text-white flex flex-col items-center justify-center p-6 font-sans overflow-hidden">
      {/* Atmospheric Background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-[#3a1510] rounded-full blur-[120px] opacity-40" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-[#ff4e00] rounded-full blur-[120px] opacity-20" />
      </div>

      <main className="relative z-10 w-full max-w-md flex flex-col items-center gap-12">
        <header className="text-center space-y-2">
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl font-light tracking-tight"
          >
            Stephi's Agent
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.6 }}
            transition={{ delay: 0.2 }}
            className="text-sm uppercase tracking-[0.2em] font-medium text-orange-200/60"
          >
            Multilingual Voice Assistant
          </motion.p>
        </header>

        {/* Visualizer / Interaction Area */}
        <div className="relative w-64 h-64 flex items-center justify-center">
          <AnimatePresence>
            {isSpeaking && (
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1.2, opacity: 0.3 }}
                exit={{ scale: 0.8, opacity: 0 }}
                transition={{ repeat: Infinity, duration: 1.5, repeatType: "reverse" }}
                className="absolute inset-0 bg-orange-500 rounded-full blur-3xl"
              />
            )}
          </AnimatePresence>
          
          <motion.div 
            animate={isConnected ? { scale: [1, 1.05, 1] } : {}}
            transition={{ repeat: Infinity, duration: 3 }}
            className={`relative z-10 w-48 h-48 rounded-full border border-white/10 flex items-center justify-center backdrop-blur-sm bg-white/5 shadow-2xl ${isConnected ? 'border-orange-500/30' : ''}`}
          >
            {isConnected ? (
              <div className="flex items-center gap-1">
                {[...Array(5)].map((_, i) => (
                  <motion.div
                    key={i}
                    animate={isSpeaking || isRecording ? { height: [10, 40, 10] } : { height: 10 }}
                    transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.1 }}
                    className="w-1 bg-orange-500 rounded-full"
                  />
                ))}
              </div>
            ) : (
              <VolumeX className="w-12 h-12 text-white/20" />
            )}
          </motion.div>
        </div>

        <div className="flex flex-col items-center gap-6 w-full">
          <button
            onClick={toggleConnection}
            className={`group relative px-8 py-4 rounded-full font-medium transition-all duration-500 overflow-hidden ${
              isConnected 
                ? 'bg-white/10 text-white hover:bg-white/20' 
                : 'bg-orange-600 text-white hover:bg-orange-500 shadow-[0_0_30px_rgba(234,88,12,0.3)]'
            }`}
          >
            <span className="relative z-10 flex items-center gap-3">
              {isConnected ? (
                <>
                  <MicOff className="w-5 h-5" />
                  End Conversation
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5" />
                  Start Speaking
                </>
              )}
            </span>
          </button>

          {error && (
            <motion.p 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-red-400 text-sm font-medium"
            >
              {error}
            </motion.p>
          )}

          <div className="grid grid-cols-2 gap-4 w-full mt-4">
            <div className="p-4 rounded-2xl bg-white/5 border border-white/5 text-center">
              <p className="text-[10px] uppercase tracking-widest text-white/40 mb-1">Status</p>
              <p className="text-sm font-mono">{isConnected ? 'CONNECTED' : 'IDLE'}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white/5 border border-white/5 text-center">
              <p className="text-[10px] uppercase tracking-widest text-white/40 mb-1">Languages</p>
              <p className="text-sm font-mono">EN • FR • PT • ES</p>
            </div>
          </div>
        </div>
      </main>

      <footer className="fixed bottom-8 text-white/20 text-[10px] uppercase tracking-[0.3em] font-medium">
        Stephanie León • Fashion Business Student
      </footer>
    </div>
  );
}

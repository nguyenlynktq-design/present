import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Image as ImageIcon,
  Type,
  Sparkles,
  Download,
  RefreshCw,
  Upload,
  Layout,
  X,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  FileText,
  Volume2,
  Pause,
  Play,
  Mic,
  Square,
  Star,
  Trophy,
  ThumbsUp,
  Target,
  Languages,
  Settings,
  Key,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import html2canvas from 'html2canvas';
import { generateContent, generateImage, generateAudio, evaluateSpeech, EnglishLevel, EvaluationResult, getApiKey, setApiKey as saveApiKey, getSelectedModel, setSelectedModel as saveSelectedModel, TEXT_MODELS } from './services/geminiService';

type AspectRatio = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";

export default function App() {
  // Core UI State
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<EnglishLevel>("Starters");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("4:3");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [generatedPrompt, setGeneratedPrompt] = useState<string | null>(null);
  const [readingText, setReadingText] = useState<string | null>(null);
  const [translationText, setTranslationText] = useState<string | null>(null);
  const [vocabulary, setVocabulary] = useState<any[]>([]);
  const [showTranslation, setShowTranslation] = useState(false);
  const [generatedTopicName, setGeneratedTopicName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const posterRef = useRef<HTMLDivElement>(null);

  // API Key & Model State
  const [showApiModal, setShowApiModal] = useState(false);
  const [apiKey, setApiKeyState] = useState(getApiKey());
  const [selectedModel, setSelectedModelState] = useState(getSelectedModel());
  const [currentModelUsed, setCurrentModelUsed] = useState<string | null>(null);

  // Show modal on first load if no API key
  useEffect(() => {
    if (!getApiKey()) {
      setShowApiModal(true);
    }
  }, []);

  const handleSaveApiKey = useCallback((key: string, model?: string) => {
    saveApiKey(key);
    setApiKeyState(key);
    if (model) {
      saveSelectedModel(model);
      setSelectedModelState(model);
    }
    setShowApiModal(false);
    // Clear error when changing key (per SKILL.md)
    if (error) {
      setError(null);
    }
  }, [error]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerate = async () => {
    if (!getApiKey()) {
      setShowApiModal(true);
      return;
    }
    if (!topic && !imagePreview) {
      setError("Vui lòng nhập chủ đề hoặc tải ảnh lên.");
      return;
    }

    setIsGenerating(true);
    setError(null);
    setGeneratedImage(null);
    setReadingText(null);
    setCurrentModelUsed(null);

    try {
      // 1. Generate the optimized prompt and reading text (with retry/fallback)
      const { prompt, readingText, topicName, translation, vocabulary } = await generateContent(
        topic || "A scene based on the provided image",
        level,
        imagePreview || undefined,
        (model) => setCurrentModelUsed(model)
      );
      setGeneratedPrompt(prompt);
      setReadingText(readingText);
      setTranslationText(translation);
      setVocabulary(vocabulary);
      setGeneratedTopicName(topicName);
      setShowTranslation(false);
      setAudioUrl(null);
      setEvaluation(null);

      // 2. Generate the image and audio in parallel for speed
      setIsAudioLoading(true);
      const [imageUrl, audioUrl] = await Promise.all([
        generateImage(prompt, aspectRatio),
        readingText ? generateAudio(readingText, level).catch(err => {
          console.error("Background audio generation failed", err);
          setError("Không thể tạo âm thanh bài đọc. Bạn vẫn có thể luyện nói bình thường.");
          return null;
        }) : Promise.resolve(null)
      ]);

      setGeneratedImage(imageUrl);
      if (audioUrl) {
        setAudioUrl(audioUrl);
      }
      setIsAudioLoading(false);
    } catch (err: any) {
      console.error(err);
      const msg = err?.message || '';
      if (msg === 'API_KEY_MISSING') {
        setShowApiModal(true);
        setError(null);
      } else if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        setError(`API Key hết quota (${msg}). Vui lòng đổi API Key hoặc thử lại sau.`);
      } else {
        setError(`Có lỗi xảy ra: ${msg || 'Vui lòng thử lại.'}`);
      }
      setIsAudioLoading(false);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRetry = () => {
    setError(null);
    handleGenerate();
  };

  const [isDownloading, setIsDownloading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [studentName, setStudentName] = useState('');
  const [teacherName, setTeacherName] = useState('Ms Ly English');
  const [showCertificate, setShowCertificate] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const certificateRef = useRef<HTMLDivElement>(null);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        // Use a more generic type as MediaRecorder doesn't natively produce WAV in most browsers
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await handleEvaluate(audioBlob);
        // Stop all tracks to release microphone
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setEvaluation(null);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      setError("Không thể truy cập micro. Vui lòng kiểm tra quyền truy cập.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      // Add a tiny delay before stopping to ensure the last words are captured
      setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
          setIsRecording(false);
        }
      }, 500);
    }
  };

  const handleEvaluate = async (audioBlob: Blob) => {
    if (!readingText) return;

    setIsEvaluating(true);
    try {
      // Convert blob to base64
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64Audio = (reader.result as string).split(',')[1];
        const result = await evaluateSpeech(readingText, base64Audio, level);
        setEvaluation(result);
        setIsEvaluating(false);
      };
    } catch (err) {
      console.error("Evaluation error:", err);
      setError("Có lỗi xảy ra khi chấm điểm. Vui lòng thử lại.");
      setIsEvaluating(false);
    }
  };

  const handlePlayAudio = async () => {
    if (!readingText) return;

    if (audioUrl && audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.play().catch(err => {
          console.error("Playback error:", err);
          setIsPlaying(false);
        });
        setIsPlaying(true);
      }
      return;
    }

    if (isAudioLoading) return;

    setIsPlaying(true);
    setIsAudioLoading(true);
    try {
      const url = await generateAudio(readingText, level);
      setAudioUrl(url);
    } catch (err) {
      console.error("Failed to generate audio", err);
      setError("Không thể tạo âm thanh. Vui lòng thử lại.");
      setIsPlaying(false);
    } finally {
      setIsAudioLoading(false);
    }
  };

  // Handle auto-play when audioUrl is first generated
  React.useEffect(() => {
    if (audioUrl && audioRef.current && isPlaying) {
      const audio = audioRef.current;
      audio.load(); // Force reload the new source
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(err => {
          console.error("Auto-play error:", err);
          setIsPlaying(false);
        });
      }
    }
  }, [audioUrl]);

  const downloadPoster = async () => {
    if (!posterRef.current || isDownloading) return;

    setIsDownloading(true);
    try {
      // Give a tiny delay to ensure any layout shifts are settled
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = await html2canvas(posterRef.current, {
        useCORS: true,
        allowTaint: true,
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
        ignoreElements: (element) => {
          return element.hasAttribute('data-html2canvas-ignore');
        }
      });

      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const link = document.createElement('a');
      link.style.display = 'none';
      link.href = dataUrl;
      link.download = `kids-edu-poster-${Date.now()}.png`;

      document.body.appendChild(link);
      link.click();

      // Cleanup
      setTimeout(() => {
        document.body.removeChild(link);
        window.URL.revokeObjectURL(dataUrl);
      }, 100);

    } catch (err) {
      console.error("Failed to download poster", err);
      setError("Không thể tải poster. Vui lòng thử lại hoặc chụp màn hình.");
    } finally {
      setIsDownloading(false);
    }
  };

  const downloadCertificate = async () => {
    if (!certificateRef.current || isDownloading) return;

    setIsDownloading(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = await html2canvas(certificateRef.current, {
        useCORS: true,
        allowTaint: true,
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
        ignoreElements: (element) => {
          return element.hasAttribute('data-html2canvas-ignore');
        }
      });

      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const link = document.createElement('a');
      link.style.display = 'none';
      link.href = dataUrl;
      link.download = `Certificate_${studentName || 'Student'}.png`;

      document.body.appendChild(link);
      link.click();

      setTimeout(() => {
        document.body.removeChild(link);
        window.URL.revokeObjectURL(dataUrl);
      }, 100);

    } catch (err) {
      console.error("Failed to download certificate", err);
      setError("Không thể tải giấy chứng nhận. Vui lòng thử lại.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFF9E6] text-[#1A1A1A] font-sans selection:bg-indigo-100 relative overflow-hidden">
      {/* Decorative Background Icons */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden opacity-[0.05] z-0">
        <Star className="absolute top-10 left-10 text-yellow-500" size={120} />
        <Sparkles className="absolute top-1/4 right-20 text-indigo-500" size={100} />
        <GraduationCap className="absolute bottom-20 left-1/4 text-green-500" size={150} />
        <Trophy className="absolute bottom-1/3 right-10 text-orange-500" size={130} />
        <ImageIcon className="absolute top-1/2 left-10 text-pink-500" size={80} />
        <Mic className="absolute top-20 right-1/3 text-blue-500" size={110} />
        <Star className="absolute bottom-10 right-1/4 text-yellow-500" size={90} />
      </div>

      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-yellow-100 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-yellow-400 rounded-xl flex items-center justify-center text-white shadow-lg shadow-yellow-200">
              <Sparkles size={22} />
            </div>
            <h1 className="text-xl font-black tracking-tight text-gray-900 font-serif italic">Ms Ly English</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-4 text-sm font-medium text-gray-500">
              <span className="flex items-center gap-1.5"><CheckCircle2 size={16} className="text-green-500" /> Fun Learning</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 size={16} className="text-green-500" /> Kids Friendly</span>
            </div>
            <button
              onClick={() => setShowApiModal(true)}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold hover:bg-gray-50 transition-all shadow-sm"
              title="Cài đặt API Key"
            >
              <Settings size={16} className="text-gray-500" />
              <span className="hidden sm:inline text-gray-600">API Key</span>
              {!apiKey && (
                <span className="text-[10px] font-black text-red-500 animate-pulse">Lấy API key để sử dụng app</span>
              )}
              {apiKey && (
                <span className="w-2 h-2 bg-green-400 rounded-full"></span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          {/* Controls Panel */}
          <div className="lg:col-span-4 space-y-6">
            <section className="bg-white p-6 rounded-[2rem] shadow-xl border-4 border-yellow-200 space-y-6 relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-yellow-100 rounded-full opacity-40 blur-2xl" />
              <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-pink-100 rounded-full opacity-40 blur-2xl" />

              <div className="relative z-10 space-y-6">
                <div>
                  <label className="flex items-center gap-2 text-sm font-black text-amber-800 mb-3 uppercase tracking-wider">
                    <Type size={18} className="text-amber-500" />
                    Chủ đề hoặc Từ vựng
                  </label>
                  <textarea
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Ví dụ: Công viên, Bãi biển, Các bạn nhỏ đang chơi đùa..."
                    className="w-full h-24 p-4 bg-amber-50/50 border-2 border-amber-100 rounded-2xl focus:ring-4 focus:ring-yellow-400/20 focus:border-yellow-400 transition-all resize-none text-gray-800 placeholder:text-amber-300 font-medium"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-2 text-sm font-black text-amber-800 mb-3 uppercase tracking-wider">
                    <GraduationCap size={18} className="text-amber-500" />
                    Trình độ Tiếng Anh
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {(["Starters", "Movers", "Flyers", "A1", "A2", "B1", "B2"] as EnglishLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        onClick={() => setLevel(lvl)}
                        className={`px-1 py-2 rounded-xl text-[10px] font-black border-2 transition-all
                          ${level === lvl
                            ? 'bg-yellow-400 border-yellow-500 text-amber-900 shadow-[0_4px_0_#D97706] -translate-y-1'
                            : 'bg-white border-amber-50 text-amber-700 hover:border-amber-200 hover:bg-amber-50'}`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-2 text-sm font-black text-amber-800 mb-3 uppercase tracking-wider">
                    <ImageIcon size={18} className="text-amber-500" />
                    Ảnh tham khảo (Tùy chọn)
                  </label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative group cursor-pointer border-3 border-dashed rounded-2xl transition-all flex flex-col items-center justify-center overflow-hidden
                      ${imagePreview ? 'border-yellow-400 h-32' : 'border-amber-100 hover:border-yellow-300 h-24 bg-amber-50/30'}`}
                  >
                    {imagePreview ? (
                      <>
                        <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <RefreshCw className="text-white" />
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); setImagePreview(null); }}
                          className="absolute top-2 right-2 p-1.5 bg-white/90 rounded-full text-gray-700 hover:bg-white shadow-sm"
                        >
                          <X size={14} />
                        </button>
                      </>
                    ) : (
                      <>
                        <Upload className="text-amber-300 mb-1 group-hover:scale-110 transition-transform" size={24} />
                        <span className="text-[10px] font-black text-amber-400 uppercase">Tải ảnh lên</span>
                      </>
                    )}
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleImageUpload}
                      accept="image/*"
                      className="hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-2 text-sm font-black text-amber-800 mb-3 uppercase tracking-wider">
                    <Layout size={18} className="text-amber-500" />
                    Kích thước Ảnh
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: '4:3', label: 'Ngang (4:3)' },
                      { id: '3:4', label: 'Dọc (3:4)' },
                      { id: '16:9', label: 'Rộng (16:9)' },
                      { id: '1:1', label: 'Vuông (1:1)' },
                    ].map((ratio) => (
                      <button
                        key={ratio.id}
                        onClick={() => setAspectRatio(ratio.id as AspectRatio)}
                        className={`px-3 py-2 rounded-xl text-[10px] font-black border-2 transition-all
                          ${aspectRatio === ratio.id
                            ? 'bg-amber-100 border-amber-300 text-amber-800 shadow-inner'
                            : 'bg-white border-amber-50 text-amber-600 hover:border-amber-200'}`}
                      >
                        {ratio.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={handleGenerate}
                  disabled={isGenerating}
                  className={`w-full py-4 rounded-2xl font-black text-white shadow-xl transition-all flex items-center justify-center gap-2 text-lg
                    ${isGenerating
                      ? 'bg-amber-300 cursor-not-allowed'
                      : 'bg-yellow-500 hover:bg-yellow-600 active:scale-[0.98] shadow-yellow-200 hover:shadow-yellow-300'}`}
                  style={{ textShadow: '0 2px 4px rgba(0,0,0,0.1)' }}
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="animate-spin" size={24} />
                      Đang tạo...
                    </>
                  ) : (
                    <>
                      <Sparkles size={24} className="animate-pulse" />
                      Bắt đầu học ngay!
                    </>
                  )}
                </button>

                {error && (
                  <div className="p-4 bg-red-50 border-2 border-red-100 rounded-2xl space-y-3">
                    <div className="flex items-start gap-3 text-red-700 text-sm font-medium">
                      <AlertCircle size={18} className="shrink-0 mt-0.5" />
                      <p>{error}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setShowApiModal(true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Key size={14} />
                        Đổi API Key
                      </button>
                      <button
                        onClick={handleRetry}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm"
                      >
                        <RefreshCw size={14} />
                        🔄 Thử lại
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Preview Panel */}
          <div className="lg:col-span-8">
            <div className="bg-white rounded-[2.5rem] shadow-2xl border-4 border-yellow-100 overflow-hidden min-h-[600px] flex flex-col relative">
              <div className="p-5 border-b-4 border-yellow-50 flex items-center justify-between bg-yellow-50/30">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-yellow-400 rounded-full flex items-center justify-center text-white shadow-sm">
                    <ImageIcon size={16} />
                  </div>
                  <span className="text-sm font-black text-amber-800 uppercase tracking-widest">Góc Học Tập Của Bé</span>
                  {readingText && <span className="px-3 py-1 bg-yellow-200 text-amber-900 text-[10px] font-black rounded-full shadow-sm uppercase">{level}</span>}
                </div>
                <div className="flex items-center gap-2">
                  {generatedImage && (
                    <button
                      onClick={() => {
                        const link = document.createElement('a');
                        link.href = generatedImage;
                        link.download = `illustration-${Date.now()}.png`;
                        link.click();
                      }}
                      className="flex items-center gap-2 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors shadow-sm"
                    >
                      <ImageIcon size={14} />
                      Tải ảnh
                    </button>
                  )}
                  {generatedImage && readingText && (
                    <button
                      onClick={downloadPoster}
                      disabled={isDownloading}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-all shadow-lg
                        ${isDownloading
                          ? 'bg-indigo-400 cursor-not-allowed'
                          : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100'}`}
                    >
                      {isDownloading ? (
                        <RefreshCw className="animate-spin" size={14} />
                      ) : (
                        <Download size={14} />
                      )}
                      {isDownloading ? 'Đang xử lý...' : 'Tải Poster (Ảnh + Chữ)'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 flex items-center justify-center p-4 sm:p-8 bg-[#FAFAFA] overflow-auto">
                <AnimatePresence mode="wait">
                  {isGenerating ? (
                    <motion.div
                      key="loading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex flex-col items-center gap-4"
                    >
                      <div className="relative">
                        <div className="w-20 h-20 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin"></div>
                        <Sparkles className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-indigo-600" size={24} />
                      </div>
                      <div className="text-center space-y-1">
                        <p className="text-gray-600 font-bold animate-pulse">
                          {!generatedPrompt ? '✍️ Đang tạo nội dung bài đọc...' :
                            !generatedImage ? '🎨 Đang vẽ hình minh họa...' :
                              isAudioLoading ? '🔊 Đang tạo audio...' :
                                'Đang hoàn tất...'}
                        </p>
                        {currentModelUsed && (
                          <p className="text-[10px] text-gray-400 font-mono">Model: {currentModelUsed}</p>
                        )}
                      </div>
                    </motion.div>
                  ) : (generatedImage && readingText) ? (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="w-full flex flex-col items-center gap-6"
                    >
                      {/* The Poster to be captured */}
                      <div
                        ref={posterRef}
                        data-poster-container
                        className="p-6 flex flex-col gap-6"
                        style={{
                          fontFamily: "'Comic Sans MS', 'Chalkboard SE', 'cursive'",
                          backgroundColor: '#ffffff',
                          color: '#1a1a1a',
                          borderRadius: '16px',
                          border: '1px solid #e5e7eb',
                          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                          width: '100%',
                          maxWidth: '600px'
                        }}
                      >
                        {/* Image Section */}
                        <div className="w-full overflow-hidden" style={{ borderRadius: '12px', border: '4px solid #f8fafc', boxShadow: '0 2px 4px 0 rgba(0, 0, 0, 0.06)' }}>
                          {generatedImage ? (
                            <img
                              src={generatedImage}
                              alt="Generated Illustration"
                              className="w-full h-auto object-contain"
                              crossOrigin="anonymous"
                            />
                          ) : (
                            <div className="w-full aspect-square flex items-center justify-center" style={{ backgroundColor: '#f9fafb' }}>
                              <ImageIcon style={{ color: '#e5e7eb' }} size={48} />
                            </div>
                          )}
                        </div>

                        {/* Text Section */}
                        <div className="flex-1 p-4" style={{ backgroundColor: '#ffffff', border: '3px solid #FCD34D', borderRadius: '16px', boxShadow: '0 4px 0 #F59E0B' }}>
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                              <FileText size={20} style={{ color: '#EAB308' }} />
                              <h2 className="text-lg font-black" style={{ color: '#92400E', margin: 0 }}>Ms Ly's Reading Corner</h2>
                            </div>
                            <div className="flex items-center gap-2" data-html2canvas-ignore>
                              {translationText && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowTranslation(!showTranslation);
                                  }}
                                  className="p-2 rounded-full transition-all"
                                  style={{
                                    backgroundColor: showTranslation ? '#fef3c7' : '#f9fafb',
                                    color: showTranslation ? '#d97706' : '#9ca3af'
                                  }}
                                  title={showTranslation ? "Ẩn dịch" : "Hiện dịch"}
                                >
                                  <Languages size={18} />
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePlayAudio();
                                }}
                                disabled={isAudioLoading && !audioUrl}
                                className="p-2 rounded-full transition-all"
                                style={{
                                  backgroundColor: isPlaying ? '#e0e7ff' : isAudioLoading ? '#f3f4f6' : '#f9fafb',
                                  color: isPlaying ? '#4f46e5' : isAudioLoading ? '#d1d5db' : '#9ca3af'
                                }}
                                title={isPlaying ? "Dừng" : "Nghe bài đọc"}
                              >
                                {isAudioLoading && !audioUrl ? (
                                  <RefreshCw size={18} className="animate-spin" />
                                ) : isPlaying ? (
                                  <Pause size={18} />
                                ) : (
                                  <Volume2 size={18} />
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Audio Player with Progress/Time - Moved outside text box for better UI and hidden from poster capture */}
                          {audioUrl && (
                            <div className="mb-4 px-2" data-html2canvas-ignore>
                              <audio
                                ref={audioRef}
                                src={audioUrl}
                                onEnded={() => setIsPlaying(false)}
                                onPause={() => setIsPlaying(false)}
                                onPlay={() => setIsPlaying(true)}
                                controls
                                className="w-full h-8 scale-90 origin-left opacity-80 hover:opacity-100 transition-opacity"
                              />
                            </div>
                          )}

                          <div className={`grid grid-cols-1 ${showTranslation && translationText ? 'md:grid-cols-2' : ''} gap-4`}>
                            <div className="space-y-2">
                              <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#818cf8' }}>English</div>
                              <div className="text-sm sm:text-base leading-relaxed whitespace-pre-wrap font-medium" style={{ color: '#1f2937' }}>
                                {readingText}
                              </div>
                            </div>

                            <AnimatePresence mode="wait">
                              {showTranslation && translationText && (
                                <motion.div
                                  initial={{ opacity: 0, x: 20 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  exit={{ opacity: 0, x: 20 }}
                                  className="space-y-2 pt-4 md:pt-0 md:pl-4 md:border-l-2"
                                  style={{ borderLeftColor: '#fef3c7' }}
                                >
                                  <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#fbbf24' }}>Tiếng Việt</div>
                                  <div className="text-sm sm:text-base leading-relaxed whitespace-pre-wrap italic" style={{ color: '#4b5563' }}>
                                    {translationText}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {vocabulary && vocabulary.length > 0 && (
                            <div className="mt-6 pt-4 border-t-2" style={{ borderTopColor: '#fef3c7' }}>
                              <div className="flex items-center gap-2 mb-3">
                                <Target size={18} style={{ color: '#ec4899' }} />
                                <h3 className="text-sm font-black uppercase tracking-wider" style={{ color: '#be185d' }}>Từ vựng mới (Word Bank)</h3>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {vocabulary.map((item, idx) => (
                                  <div key={idx} className="p-2 rounded-lg border flex flex-col" style={{ backgroundColor: 'rgba(253, 242, 248, 0.5)', borderColor: '#fce7f3' }}>
                                    <div className="flex items-baseline gap-2">
                                      <span className="font-bold" style={{ color: '#4338ca' }}>{item.word}</span>
                                      <span className="text-[10px] font-mono" style={{ color: '#6b7280' }}>{item.ipa}</span>
                                    </div>
                                    <AnimatePresence>
                                      {showTranslation && (
                                        <motion.span
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          exit={{ opacity: 0, height: 0 }}
                                          className="text-xs italic overflow-hidden"
                                          style={{ color: '#4b5563' }}
                                        >
                                          {item.meaning}
                                        </motion.span>
                                      )}
                                    </AnimatePresence>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* AI Teacher Section */}
                        <div className="mt-2 space-y-4" data-html2canvas-ignore>
                          <div className="flex flex-col items-center gap-3 p-4 bg-indigo-50/50 rounded-xl border border-indigo-100">
                            <div className="flex items-center gap-2 text-indigo-700 font-bold text-sm">
                              <Mic size={18} className="text-pink-500" />
                              <span className="text-pink-700">Ms Ly English: Luyện nói cùng cô giáo</span>
                            </div>

                            {!evaluation && !isEvaluating && (
                              <button
                                onClick={isRecording ? stopRecording : startRecording}
                                className={`flex items-center gap-3 px-8 py-4 rounded-2xl font-black text-white transition-all shadow-xl text-lg
                                  ${isRecording
                                    ? 'bg-red-500 hover:bg-red-600 animate-pulse scale-105'
                                    : 'bg-pink-500 hover:bg-pink-600 hover:-translate-y-1'}`}
                                style={{ textShadow: '0 2px 4px rgba(0,0,0,0.1)' }}
                              >
                                {isRecording ? <Square size={24} fill="currentColor" /> : <Mic size={24} />}
                                {isRecording ? 'Đang nghe bé nói...' : 'Bắt đầu luyện nói'}
                              </button>
                            )}

                            {isRecording && (
                              <p className="text-[10px] text-red-400 font-bold animate-pulse">
                                Mẹo: Sau khi đọc xong, bé chờ 1 giây rồi hãy nhấn nút dừng nhé!
                              </p>
                            )}

                            {isEvaluating && (
                              <div className="flex flex-col items-center gap-3 py-4 animate-pulse">
                                <RefreshCw className="animate-spin text-pink-500" size={32} />
                                <div className="text-center">
                                  <p className="text-sm font-black text-pink-600">Cô Ly đang nghe và chấm điểm cho con nhé...</p>
                                  <p className="text-[10px] text-pink-400 font-medium">Bé chờ cô một chút xíu thôi!</p>
                                </div>
                              </div>
                            )}

                            {evaluation && (
                              <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="w-full space-y-4"
                              >
                                <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-indigo-100 shadow-sm">
                                  <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 bg-yellow-100 rounded-full flex items-center justify-center text-yellow-600">
                                      <Star size={24} fill="currentColor" />
                                    </div>
                                    <div>
                                      <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Điểm số CEFR</div>
                                      <div className="text-2xl font-black text-indigo-600">{evaluation.score}/10</div>
                                    </div>
                                  </div>
                                  <button
                                    onClick={startRecording}
                                    className="text-xs font-bold text-indigo-600 hover:underline"
                                  >
                                    Thử lại
                                  </button>
                                </div>

                                <div className="bg-white p-4 rounded-xl border border-indigo-100 shadow-sm space-y-3">
                                  <div className="flex items-start gap-2">
                                    <ThumbsUp size={16} style={{ color: '#22c55e' }} className="mt-1 shrink-0" />
                                    <p className="text-sm text-gray-700 leading-relaxed italic">"{evaluation.feedback}"</p>
                                  </div>

                                  <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-50">
                                    <div className="space-y-1.5">
                                      <div className="text-[10px] font-bold text-green-600 uppercase tracking-wider">Ưu điểm</div>
                                      {evaluation.strengths.map((s, i) => (
                                        <div key={i} className="text-[11px] text-gray-600 flex items-center gap-1">
                                          <div className="w-1 h-1 bg-green-400 rounded-full" />
                                          {s}
                                        </div>
                                      ))}
                                    </div>
                                    <div className="space-y-1.5">
                                      <div className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">Cần cải thiện</div>
                                      {evaluation.improvements.map((imp, i) => (
                                        <div key={i} className="text-[11px] text-gray-600 flex items-center gap-1">
                                          <div className="w-1 h-1 bg-orange-400 rounded-full" />
                                          {imp}
                                        </div>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Certificate Inputs */}
                                  <div className="pt-4 border-t border-indigo-50 space-y-3">
                                    <div className="grid grid-cols-2 gap-3">
                                      <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-gray-400 uppercase">Tên học sinh</label>
                                        <input
                                          type="text"
                                          value={studentName}
                                          onChange={(e) => setStudentName(e.target.value)}
                                          placeholder="Nhập tên bé..."
                                          className="w-full px-3 py-2 text-xs border border-indigo-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                                        />
                                      </div>
                                      <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-gray-400 uppercase">Tên giáo viên</label>
                                        <input
                                          type="text"
                                          value={teacherName}
                                          onChange={(e) => setTeacherName(e.target.value)}
                                          placeholder="Tên giáo viên..."
                                          className="w-full px-3 py-2 text-xs border border-indigo-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                                        />
                                      </div>
                                    </div>
                                    <button
                                      onClick={() => setShowCertificate(true)}
                                      className="w-full py-3.5 bg-gradient-to-r from-yellow-400 to-orange-500 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:from-yellow-500 hover:to-orange-600 transition-all shadow-lg hover:shadow-orange-200 hover:-translate-y-1"
                                    >
                                      <Trophy size={20} className="animate-bounce" />
                                      NHẬN GIẤY CHỨNG NHẬN NGAY!
                                    </button>
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </div>
                        </div>

                        <AnimatePresence>
                          {showCertificate && evaluation && (
                            <motion.div
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                              onClick={() => setShowCertificate(false)}
                            >
                              <motion.div
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.9, opacity: 0 }}
                                className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden relative"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  onClick={() => setShowCertificate(false)}
                                  className="absolute top-4 right-4 p-2 bg-gray-100 rounded-full text-gray-500 hover:bg-gray-200 transition-colors z-10"
                                >
                                  <X size={20} />
                                </button>

                                <div className="p-8 overflow-auto max-h-[80vh]">
                                  {/* Certificate Design */}
                                  <div
                                    ref={certificateRef}
                                    className="relative w-full aspect-[1.414/1] bg-white p-12 flex flex-col items-center justify-between text-center font-serif"
                                    style={{
                                      border: '16px double #EAB308',
                                      backgroundImage: 'radial-gradient(circle at 2px 2px, #fef3c7 1px, transparent 0)',
                                      backgroundSize: '32px 32px',
                                      backgroundColor: '#ffffff'
                                    }}
                                  >
                                    {/* Decorative Corners */}
                                    <div className="absolute top-4 left-4 w-20 h-20 rounded-tl-lg" style={{ borderTop: '8px solid #FACC15', borderLeft: '8px solid #FACC15' }} />
                                    <div className="absolute top-4 right-4 w-20 h-20 rounded-tr-lg" style={{ borderTop: '8px solid #FACC15', borderRight: '8px solid #FACC15' }} />
                                    <div className="absolute bottom-4 left-4 w-20 h-20 rounded-bl-lg" style={{ borderBottom: '8px solid #FACC15', borderLeft: '8px solid #FACC15' }} />
                                    <div className="absolute bottom-4 right-4 w-20 h-20 rounded-br-lg" style={{ borderBottom: '8px solid #FACC15', borderRight: '8px solid #FACC15' }} />

                                    <div className="space-y-4">
                                      <div className="flex justify-center">
                                        <div className="w-24 h-24 rounded-full flex items-center justify-center" style={{ background: 'linear-gradient(to bottom right, #1E40AF, #3B82F6)', border: '4px solid #ffffff', color: '#ffffff', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)' }}>
                                          <Trophy size={48} style={{ color: '#ffffff' }} />
                                        </div>
                                      </div>
                                      <h1 className="text-4xl font-black uppercase tracking-widest" style={{ color: '#1E3A8A', textShadow: '2px 2px 0 rgba(30,58,138,0.1)' }}>Certificate of Excellence</h1>
                                      <p className="text-xl italic font-medium" style={{ color: '#3B82F6' }}>This award is proudly presented to</p>
                                    </div>

                                    <div className="space-y-4">
                                      <h2 className="text-6xl font-black border-b-4 pb-4 min-w-[400px] font-serif italic" style={{ color: '#1E3A8A', borderBottomColor: '#DBEAFE' }}>
                                        {studentName || "Little Star"}
                                      </h2>
                                      <div className="space-y-1">
                                        <p className="text-xl font-medium" style={{ color: '#4B5563' }}>For outstanding performance in English Speaking</p>
                                        <p className="text-lg font-bold italic" style={{ color: '#6B7280' }}>Topic: {generatedTopicName || topic || "General English"}</p>
                                      </div>
                                      <div className="inline-block px-6 py-2 rounded-full text-2xl font-black uppercase tracking-widest border-2" style={{ backgroundColor: '#EFF6FF', color: '#1E40AF', borderColor: '#DBEAFE' }}>
                                        Level: {level}
                                      </div>
                                    </div>

                                    <div className="px-12 py-6 rounded-[2rem] border-4" style={{ background: 'linear-gradient(to bottom right, #F0F9FF, #E0F2FE)', borderColor: '#ffffff', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)' }}>
                                      <p className="text-xs uppercase font-black tracking-[0.2em] mb-2" style={{ color: '#3B82F6' }}>Final Score</p>
                                      <p className="text-6xl font-black" style={{ color: '#1E40AF', textShadow: '3px 3px 0 white' }}>{evaluation.score}<span className="text-2xl" style={{ color: '#60A5FA' }}>/10</span></p>
                                    </div>

                                    <div className="w-full flex justify-between items-end pt-12 px-8">
                                      <div className="text-left space-y-2">
                                        <p className="text-sm font-black" style={{ color: '#1E40AF' }}>{new Date().toLocaleDateString('vi-VN')}</p>
                                        <div className="w-48 border-b-2" style={{ borderBottomColor: '#DBEAFE' }} />
                                        <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: '#3B82F6' }}>Date of Issue</p>
                                      </div>
                                      <div className="text-right space-y-2">
                                        <p className="text-xl font-black font-serif italic" style={{ color: '#1E3A8A' }}>{teacherName}</p>
                                        <div className="w-48 border-b-2" style={{ borderBottomColor: '#DBEAFE' }} />
                                        <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: '#3B82F6' }}>Head Teacher</p>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                <div className="p-6 bg-gray-50 border-t border-gray-100 flex gap-4">
                                  <button
                                    onClick={() => setShowCertificate(false)}
                                    className="flex-1 py-3 bg-white border border-gray-200 text-gray-600 rounded-xl font-bold hover:bg-gray-100 transition-colors"
                                  >
                                    Đóng
                                  </button>
                                  <button
                                    onClick={downloadCertificate}
                                    disabled={isDownloading}
                                    className="flex-[2] py-3 bg-indigo-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-colors shadow-lg disabled:opacity-50"
                                  >
                                    {isDownloading ? <RefreshCw size={20} className="animate-spin" /> : <Download size={20} />}
                                    Tải Giấy Chứng Nhận (PNG)
                                  </button>
                                </div>
                              </motion.div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Footer in Poster */}
                        <div className="flex justify-between items-center pt-2" style={{ borderTop: '1px solid #f3f4f6' }}>
                          <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: '#9ca3af' }}>Ms Ly English</span>
                          <span className="text-[10px] font-black" style={{ color: '#F59E0B' }}>Level: {level}</span>
                        </div>
                      </div>

                      {/* AI Prompt Debug (Optional) */}
                      {generatedPrompt && (
                        <div className="w-full max-w-[600px] p-4 bg-indigo-50/50 rounded-xl border border-indigo-100/50">
                          <p className="text-[10px] uppercase font-bold text-indigo-400 mb-1 tracking-widest">AI Prompt</p>
                          <p className="text-xs text-indigo-900/70 italic leading-relaxed">{generatedPrompt}</p>
                        </div>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-center space-y-4 max-w-xs"
                    >
                      <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto text-gray-300">
                        <ImageIcon size={40} />
                      </div>
                      <div className="space-y-2">
                        <h3 className="font-bold text-gray-700">Chưa có Poster nào</h3>
                        <p className="text-sm text-gray-400">Chọn trình độ, nhập chủ đề và nhấn nút tạo để bắt đầu!</p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-4 py-12 text-center">
        <p className="text-sm text-gray-400 flex items-center justify-center gap-1">
          Bản quyền Ms Ly AI <Sparkles size={14} className="text-indigo-400" />
        </p>
      </footer>

      {/* API Key Modal */}
      <AnimatePresence>
        {showApiModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => { if (apiKey) setShowApiModal(false); }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 border-b border-gray-100">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gradient-to-br from-yellow-400 to-orange-500 rounded-xl flex items-center justify-center text-white shadow-lg">
                      <Key size={20} />
                    </div>
                    <div>
                      <h2 className="text-lg font-black text-gray-900">Thiết lập API Key</h2>
                      <p className="text-xs text-gray-400">Cần API Key để sử dụng Gemini AI</p>
                    </div>
                  </div>
                  {apiKey && (
                    <button
                      onClick={() => setShowApiModal(false)}
                      className="p-2 bg-gray-100 rounded-full text-gray-500 hover:bg-gray-200"
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-6 space-y-5">
                {/* Model Selection */}
                <div>
                  <label className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2 block">Chọn Model AI</label>
                  <div className="grid grid-cols-3 gap-2">
                    {TEXT_MODELS.map((model, idx) => (
                      <button
                        key={model}
                        onClick={() => {
                          setSelectedModelState(model);
                          saveSelectedModel(model);
                        }}
                        className={`p-3 rounded-xl border-2 text-center transition-all ${selectedModel === model
                          ? 'border-yellow-400 bg-yellow-50 shadow-[0_4px_0_#D97706] -translate-y-0.5'
                          : 'border-gray-100 bg-white hover:border-gray-200'
                          }`}
                      >
                        <div className={`text-[10px] font-black ${selectedModel === model ? 'text-amber-700' : 'text-gray-500'
                          }`}>
                          {model.replace('gemini-', '').replace('-preview', '')}
                        </div>
                        {idx === 0 && (
                          <span className="text-[8px] font-bold text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full mt-1 inline-block">Default</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* API Key Input */}
                <div>
                  <label className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2 block">API Key</label>
                  <input
                    type="password"
                    defaultValue={apiKey}
                    placeholder="Dán API Key vào đây..."
                    className="w-full px-4 py-3 bg-gray-50 border-2 border-gray-100 rounded-xl focus:ring-4 focus:ring-yellow-400/20 focus:border-yellow-400 transition-all text-sm font-mono"
                    id="api-key-input"
                  />
                  <a
                    href="https://aistudio.google.com/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 mt-2 text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors"
                  >
                    <ExternalLink size={12} />
                    Lấy API Key miễn phí tại Google AI Studio
                  </a>
                </div>

                {/* Current Model Indicator */}
                {currentModelUsed && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 rounded-lg">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                    <span className="text-xs font-bold text-blue-700">Đang dùng model: {currentModelUsed}</span>
                  </div>
                )}

                {/* Save Button */}
                <button
                  onClick={() => {
                    const input = document.getElementById('api-key-input') as HTMLInputElement;
                    const key = input?.value?.trim();
                    if (key) {
                      handleSaveApiKey(key, selectedModel);
                    }
                  }}
                  className="w-full py-3.5 bg-gradient-to-r from-yellow-400 to-orange-500 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 hover:from-yellow-500 hover:to-orange-600 transition-all shadow-lg hover:shadow-orange-200 hover:-translate-y-0.5"
                >
                  <Key size={18} />
                  Lưu & Bắt đầu học
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

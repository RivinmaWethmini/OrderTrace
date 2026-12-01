import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Camera,
  ClipboardPaste,
  FileAudio,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  Plus,
  Receipt,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DEMO_CONVERSATION_PRESETS } from '../../shared/seedData.ts';
import type {
  AppSettings,
  ConversationInput,
  MessageModality,
  OrderRecord,
  WorkspaceMode,
} from '../../shared/types.ts';
import {
  api,
  formatModalityLabel,
  parseWhatsAppPaste,
  readFileAsDataUrl,
  resizeImageFile,
  sha256Short,
} from '../api.ts';

interface NewAnalysisPageProps {
  workspace: WorkspaceMode;
  settings: AppSettings;
  onAnalysisComplete: (order: OrderRecord) => void;
}

const SHOP_TYPES = [
  'Clothing Shop',
  'Instagram Store',
  'Home Bakery',
  'Handloom & Sarees',
  'Wholesale',
];

// Keep only everyday shop examples in the customer-facing UI (hide security/dev test preset)
const SHOP_EXAMPLES = DEMO_CONVERSATION_PRESETS.filter(
  (p) => p.id !== 'preset-prompt-injection'
).map((p) => {
  if (p.id === 'preset-kurunegala-malabe') {
    return {
      ...p,
      shortTitle: 'Size change & new city',
      shortNote: '2 Medium tops split into 1 M + 1 L, moved to Malabe.',
    };
  }
  if (p.id === 'preset-cake-payment-mismatch') {
    return {
      ...p,
      shortTitle: 'Cake order + short bank slip',
      shortNote: 'Sinhala & Singlish bakery order with slip shortfall.',
    };
  }
  return {
    ...p,
    shortTitle: 'Tamil & English stock check',
    shortNote: 'Batik saree & kurta order with low stock and unclear edit.',
  };
});

export function NewAnalysisPage({
  workspace,
  settings,
  onAnalysisComplete,
}: NewAnalysisPageProps) {
  const [businessType, setBusinessType] = useState(SHOP_TYPES[0]);
  const [inputs, setInputs] = useState<ConversationInput[]>([]);
  const [draftText, setDraftText] = useState('');
  const [draftTimestamp, setDraftTimestamp] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [draftSender, setDraftSender] = useState<'customer' | 'seller'>('customer');

  const [showPasteBox, setShowPasteBox] = useState(false);
  const [whatsAppRaw, setWhatsAppRaw] = useState('');

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pendingModalityRef = useRef<MessageModality>('screenshot');

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const addTextMessage = async () => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    const hash = await sha256Short(trimmed);
    const item: ConversationInput = {
      id: `msg-${inputs.length + 1}-${Date.now().toString(36).slice(-3)}`,
      orderIndex: inputs.length,
      timestamp: draftTimestamp.trim() || 'Now',
      sender: draftSender,
      modality: 'text',
      text: trimmed,
      contentHash: hash,
    };
    setInputs((prev) => [...prev, item]);
    setDraftText('');
  };

  const handleImportWhatsApp = async () => {
    const parsed = parseWhatsAppPaste(whatsAppRaw);
    if (parsed.length === 0) return;
    const newItems: ConversationInput[] = [];
    for (let i = 0; i < parsed.length; i++) {
      const p = parsed[i];
      newItems.push({
        id: `wa-${inputs.length + i + 1}-${Date.now().toString(36).slice(-3)}`,
        orderIndex: inputs.length + i,
        timestamp: p.timestamp,
        sender: p.sender,
        modality: 'whatsapp_paste',
        text: p.text,
        contentHash: await sha256Short(p.text),
      });
    }
    setInputs((prev) => [...prev, ...newItems]);
    setWhatsAppRaw('');
    setShowPasteBox(false);
  };

  const triggerFilePicker = (modality: MessageModality, accept: string) => {
    pendingModalityRef.current = modality;
    if (fileInputRef.current) {
      fileInputRef.current.accept = accept;
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileSelected = async (
    files: FileList | null,
    forcedModality?: MessageModality
  ) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const modality = forcedModality || pendingModalityRef.current;
    const maxBytes = settings.maxAttachmentSizeMb * 1024 * 1024;

    for (const file of Array.from(files)) {
      try {
        let dataUrl: string;
        let mimeType = file.type;
        let sizeBytes = file.size;

        if (file.type.startsWith('image/')) {
          const resized = await resizeImageFile(file, settings.maxImageDimensionPx);
          dataUrl = resized.dataUrl;
          mimeType = resized.mimeType;
          sizeBytes = resized.sizeBytes;
        } else {
          if (file.size > maxBytes) {
            setErrorMsg(`${file.name} is too large. Please keep files under ${settings.maxAttachmentSizeMb} MB.`);
            continue;
          }
          dataUrl = await readFileAsDataUrl(file);
        }

        if (sizeBytes > maxBytes) {
          setErrorMsg(`${file.name} is too large. Please try a smaller file.`);
          continue;
        }

        const hash = await sha256Short(dataUrl);
        setInputs((prev) => [
          ...prev,
          {
            id: `att-${prev.length + 1}-${Date.now().toString(36).slice(-3)}`,
            orderIndex: prev.length,
            timestamp:
              draftTimestamp.trim() ||
              new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            sender: 'customer',
            modality,
            fileName: file.name,
            mimeType,
            dataUrl,
            sizeBytes,
            contentHash: hash,
            text: '',
          },
        ]);
      } catch (err: any) {
        setErrorMsg(err?.message || `Could not add ${file.name}`);
      }
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Voice recording is not supported in this browser. You can upload an audio file instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result);
          const hash = await sha256Short(dataUrl);
          setInputs((prev) => [
            ...prev,
            {
              id: `rec-${prev.length + 1}-${Date.now().toString(36).slice(-3)}`,
              orderIndex: prev.length,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              sender: 'customer',
              modality: 'recorded_audio',
              fileName: `voice-note-${prev.length + 1}.webm`,
              mimeType,
              dataUrl,
              sizeBytes: blob.size,
              durationSec: recordSeconds,
              contentHash: hash,
              text: '',
            },
          ]);
        };
        reader.readAsDataURL(blob);
        setIsRecording(false);
        setRecordSeconds(0);
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((sec) => {
          if (sec + 1 >= settings.maxAudioDurationSec) {
            recorder.stop();
            return sec;
          }
          return sec + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('Microphone access was blocked. You can upload a voice note file instead.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const moveInput = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= inputs.length) return;
    setInputs((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy.map((item, idx) => ({ ...item, orderIndex: idx }));
    });
  };

  const removeInput = (id: string) => {
    setInputs((prev) => prev.filter((item) => item.id !== id));
  };

  const updateInputField = (id: string, patch: Partial<ConversationInput>) => {
    setInputs((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const loadExample = async (presetId: string) => {
    const preset = SHOP_EXAMPLES.find((p) => p.id === presetId);
    if (!preset) return;
    setErrorMsg(null);
    const hydrated: ConversationInput[] = [];
    for (let i = 0; i < preset.inputs.length; i++) {
      const inp = preset.inputs[i];
      hydrated.push({
        ...inp,
        id: `msg-${i + 1}`,
        orderIndex: i,
        contentHash: await sha256Short(inp.text || `${i}`),
      });
    }
    setInputs(hydrated);
  };

  const handleReadOrder = async () => {
    setErrorMsg(null);
    let finalInputs = [...inputs];
    if (draftText.trim()) {
      const hash = await sha256Short(draftText.trim());
      finalInputs.push({
        id: `msg-${finalInputs.length + 1}`,
        orderIndex: finalInputs.length,
        timestamp: draftTimestamp.trim() || 'Now',
        sender: draftSender,
        modality: 'text',
        text: draftText.trim(),
        contentHash: hash,
      });
      setDraftText('');
      setInputs(finalInputs);
    }

    if (finalInputs.length === 0) {
      setErrorMsg('Add at least one customer message, photo, or voice note first.');
      return;
    }

    setAnalyzing(true);
    try {
      const { order } = await api.analyzeOrder({
        workspace,
        businessType,
        inputs: finalInputs.map((item, idx) => ({ ...item, orderIndex: idx })),
      });
      onAnalysisComplete(order);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not read this order right now. Please try again.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#B68D58] mb-1">
            {workspace === 'sample' ? 'Demo Store' : 'My Store'}
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
            New Order
          </h1>
          <p className="text-sm text-[#1E2421]/65 mt-1">
            Paste messages or attach screenshots, voice notes, photos, and bank slips.
          </p>
        </div>

        <select
          aria-label="Shop category"
          value={businessType}
          onChange={(e) => setBusinessType(e.target.value)}
          className="text-sm bg-white border border-[#E7E2D8] rounded-lg px-3.5 py-2 text-[#1E2421] font-medium self-start sm:self-auto"
        >
          {SHOP_TYPES.map((bt) => (
            <option key={bt} value={bt}>
              {bt}
            </option>
          ))}
        </select>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <p>{errorMsg}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Composer */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label="Message time"
                  value={draftTimestamp}
                  onChange={(e) => setDraftTimestamp(e.target.value)}
                  placeholder="10:15 AM"
                  className="w-24 font-mono text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2.5 py-1.5 text-[#1E2421]"
                />
                <div className="flex items-center gap-0.5 p-0.5 bg-[#F2EFE9] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDraftSender('customer')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      draftSender === 'customer'
                        ? 'bg-white text-[#1E2421] shadow-2xs'
                        : 'text-[#1E2421]/60'
                    }`}
                  >
                    Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftSender('seller')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      draftSender === 'seller'
                        ? 'bg-white text-[#1E2421] shadow-2xs'
                        : 'text-[#1E2421]/60'
                    }`}
                  >
                    You
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B63] hover:text-[#14534D] cursor-pointer whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                {showPasteBox ? 'Close WhatsApp Paste' : 'Paste WhatsApp Chat'}
              </button>
            </div>

            {showPasteBox && (
              <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E7E2D8] space-y-3">
                <textarea
                  rows={4}
                  value={whatsAppRaw}
                  onChange={(e) => setWhatsAppRaw(e.target.value)}
                  placeholder="Paste copied WhatsApp messages here..."
                  className="w-full rounded-lg border border-[#E7E2D8] bg-white p-3 text-sm text-[#1E2421]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#1E2421]/65 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleImportWhatsApp}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer"
                  >
                    Add Messages
                  </button>
                </div>
              </div>
            )}

            <textarea
              rows={3}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Type or paste a message in English, Sinhala (සිංහල), Singlish, or Tamil (தமிழ்)..."
              className="w-full rounded-xl border border-[#E7E2D8] bg-[#FAF8F4]/60 focus:bg-white p-3.5 text-sm text-[#1E2421]"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFileSelected(e.target.files)}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleFileSelected(e.target.files, 'product_photo')}
                />

                <button
                  type="button"
                  onClick={() =>
                    triggerFilePicker('screenshot', 'image/jpeg,image/png,image/webp')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#1B6B63]" />
                  Screenshot
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerFilePicker('product_photo', 'image/jpeg,image/png,image/webp')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#1B6B63]" />
                  Photo
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerFilePicker(
                      'payment_slip',
                      'image/jpeg,image/png,image/webp,application/pdf'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5 text-[#B68D58]" />
                  Bank Slip
                </button>

                <button
                  type="button"
                  onClick={() => triggerFilePicker('voice_note', 'audio/*')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  <FileAudio className="w-3.5 h-3.5 text-[#1B6B63]" />
                  Voice Note
                </button>

                <button
                  type="button"
                  onClick={isRecording ? stopRecording : startRecording}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    isRecording
                      ? 'bg-red-50 border-red-300 text-red-800'
                      : 'bg-[#FAF8F4] hover:bg-[#F2EFE9] border-[#E7E2D8] text-[#1E2421]'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 text-red-600" />
                      <span className="font-mono tabular-nums">Stop ({recordSeconds}s)</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-[#1B6B63]" />
                      Record
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => triggerFilePicker('pdf', 'application/pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#1E2421]/70" />
                  PDF
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="sm:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E2421] bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#1B6B63]" />
                  Camera
                </button>
              </div>

              <button
                type="button"
                onClick={addTextMessage}
                disabled={!draftText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1E2421] bg-[#F2EFE9] hover:bg-[#E7E2D8] disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Message
              </button>
            </div>
          </div>

          {/* Added Messages & Files */}
          <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
                Chat Items ({inputs.length})
              </h2>
              {inputs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setInputs([])}
                  className="text-xs text-[#1E2421]/55 hover:text-red-700 cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {inputs.length === 0 ? (
              <p className="text-sm text-[#1E2421]/50 py-6 text-center">
                Messages and files you add will appear here in order.
              </p>
            ) : (
              <div className="space-y-3">
                {inputs.map((inp, idx) => (
                  <div
                    key={inp.id}
                    className="p-4 rounded-xl border border-[#E7E2D8] bg-[#FAF8F4]/70 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#1E2421]/60">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={inp.timestamp}
                          aria-label={`Time for message ${idx + 1}`}
                          onChange={(e) =>
                            updateInputField(inp.id, { timestamp: e.target.value })
                          }
                          className="w-20 font-mono text-xs bg-white border border-[#E7E2D8] rounded px-2 py-0.5 text-[#1E2421]"
                        />
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#1B6B63]">
                          {formatModalityLabel(inp.modality)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{inp.sender === 'seller' ? 'You' : 'Customer'}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveInput(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move up"
                          className="p-1 text-[#1E2421]/55 hover:text-[#1E2421] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveInput(idx, 1)}
                          disabled={idx === inputs.length - 1}
                          aria-label="Move down"
                          className="p-1 text-[#1E2421]/55 hover:text-[#1E2421] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeInput(inp.id)}
                          aria-label="Remove"
                          className="p-1 text-[#1E2421]/55 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {inp.text && (
                      <p className="text-sm text-[#1E2421] whitespace-pre-wrap">{inp.text}</p>
                    )}

                    {inp.dataUrl && inp.mimeType?.startsWith('image/') && (
                      <div className="flex items-start gap-3">
                        <img
                          src={inp.dataUrl}
                          alt={inp.fileName || 'Attachment'}
                          className="w-20 h-16 object-cover rounded-lg border border-[#E7E2D8] bg-white"
                        />
                        <div className="flex-1 space-y-1">
                          <p className="text-xs font-medium text-[#1E2421] truncate">
                            {inp.fileName}
                          </p>
                          <input
                            type="text"
                            value={inp.text || ''}
                            onChange={(e) => updateInputField(inp.id, { text: e.target.value })}
                            placeholder="Add a short note (optional)"
                            className="w-full text-xs bg-white border border-[#E7E2D8] rounded px-2.5 py-1 text-[#1E2421]"
                          />
                        </div>
                      </div>
                    )}

                    {inp.dataUrl && inp.mimeType?.startsWith('audio/') && (
                      <audio controls src={inp.dataUrl} className="w-full h-9" />
                    )}

                    {inp.dataUrl && inp.mimeType === 'application/pdf' && (
                      <div className="flex items-center gap-2 text-xs text-[#1E2421] bg-white border border-[#E7E2D8] rounded-lg px-3 py-2">
                        <FileText className="w-4 h-4 text-[#1B6B63]" />
                        <span className="truncate">{inp.fileName}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleReadOrder}
                disabled={analyzing || (inputs.length === 0 && !draftText.trim())}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Reading Order...
                  </>
                ) : (
                  'Read Order'
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Clean Quick Try Sidebar */}
        <div className="lg:col-span-4 bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
              Try an Example
            </h2>
            <p className="text-xs text-[#1E2421]/60 mt-0.5">
              Load a sample customer chat with one tap.
            </p>
          </div>

          <div className="divide-y divide-[#E7E2D8]">
            {SHOP_EXAMPLES.map((ex) => (
              <div key={ex.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#1E2421]">{ex.shortTitle}</p>
                  <button
                    type="button"
                    onClick={() => loadExample(ex.id)}
                    className="px-3 py-1 text-xs font-semibold text-[#1B6B63] hover:text-white hover:bg-[#1B6B63] border border-[#1B6B63]/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Load
                  </button>
                </div>
                <p className="text-xs text-[#1E2421]/65">{ex.shortNote}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

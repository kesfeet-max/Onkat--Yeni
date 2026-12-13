import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, Loader2, Download, Ruler, Info, Nfc, Copy, Check } from 'lucide-react';

/** Mağazaya özel check-in bağlantısı (QR ve NFC için). */
export function buildCheckinUrl(storeCode?: string): string {
  return `https://onkati.com/checkin/${storeCode || ''}`;
}

/** Esnafın kasasına asacağı hazır afiş görseli (public/assets altında). */
export const POSTER_IMAGE_SRC = '/assets/kasa-afisi-checkin.jpg';

/** Şablondaki "QR OKUT" kare alanı (896×1199 görsel piksel koordinatları). */
const QR_BOX = { x: 196, y: 371, size: 230 };
/** QR kodun beyaz kutu içinde kapladığı oran; kalan kısım dört kenarda eşit beyaz boşluktur. */
const QR_SCALE = 0.72;

/** Afiş şablonunun üzerine işletmeye özel /checkin QR kodunu basar ve PNG data URL döndürür. */
export async function renderPosterWithQr(checkinUrl: string): Promise<string> {
  const img = new Image();
  img.src = POSTER_IMAGE_SRC;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  ctx.drawImage(img, 0, 0);
  const sx = canvas.width / 896;
  const sy = canvas.height / 1199;
  const x = QR_BOX.x * sx;
  const y = QR_BOX.y * sy;
  const boxSize = QR_BOX.size * Math.min(sx, sy);
  const qrSize = boxSize * QR_SCALE;
  const offset = (boxSize - qrSize) / 2;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, checkinUrl, { margin: 0, width: Math.round(qrSize), errorCorrectionLevel: 'M' });
  // Şablondaki örnek kodu tamamen kapat, ardından QR'ı kutunun tam ortasına çiz
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, boxSize, boxSize);
  ctx.drawImage(qrCanvas, x + offset, y + offset, qrSize, qrSize);
  return canvas.toDataURL('image/png');
}

/** Baskı için desteklenen standart afiş boyutları. */
interface PosterSize {
  id: 'a4' | 'a3' | 'a5';
  /** Seçim menüsünde görünen etiket */
  label: string;
  /** Boyutun kullanım amacı */
  hint: string;
  /** CSS @page size değeri */
  pageSize: string;
  widthMm: number;
  heightMm: number;
}

const POSTER_SIZES: PosterSize[] = [
  {
    id: 'a4',
    label: 'A4 — 210 × 297 mm',
    hint: 'Kasa arkası ve duvar için en çok kullanılan standart boyut.',
    pageSize: 'A4 portrait',
    widthMm: 210,
    heightMm: 297,
  },
  {
    id: 'a3',
    label: 'A3 — 297 × 420 mm',
    hint: 'Vitrin ve uzaktan görünürlük için büyük boy afiş.',
    pageSize: 'A3 portrait',
    widthMm: 297,
    heightMm: 420,
  },
  {
    id: 'a5',
    label: 'Masaüstü Stand (A5) — 148 × 210 mm',
    hint: 'Kasa üstü pleksi stand için küçük boy afiş.',
    pageSize: 'A5 portrait',
    widthMm: 148,
    heightMm: 210,
  },
];

/**
 * Seçilen boyuta göre, kenar boşluğu olmadan tam sayfa afiş basan yazdırma HTML'i üretir.
 * `object-fit: contain` sayesinde afiş oranı korunur, taşma/kırpma olmaz.
 */
function buildPrintHtml(size: PosterSize, imageUrl: string): string {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>Onkatı Kasa Afişi — ${size.label}</title>
<style>
  @page { size: ${size.pageSize}; margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .sheet {
    width: ${size.widthMm}mm;
    height: ${size.heightMm}mm;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    page-break-after: avoid;
  }
  .sheet img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  @media print {
    html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <div class="sheet"><img src="${imageUrl}" alt="Onkatı Kasa Afişi" /></div>
</body>
</html>`;
}

/** Görselin yüklenmesini (veya hata vermesini) bekler; uzun sürerse zaman aşımına düşer. */
function waitForImage(doc: Document, timeoutMs = 8000): Promise<void> {
  return new Promise<void>((resolve) => {
    const img = doc.images[0];
    if (!img || img.complete) {
      resolve();
      return;
    }
    const done = () => resolve();
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    window.setTimeout(done, timeoutMs);
  });
}

interface StorePosterSectionProps {
  /** Mağaza kodu (örn. ONK-0042) — afişin altında bilgi olarak gösterilir. */
  storeCode?: string;
  /** Dükkan adı — indirilen dosya adında kullanılır. */
  storeName?: string;
}

/**
 * "Kasa Afişim ve QR Kodum" bölümü.
 *
 * Esnaf hazır afişi ön izleyebilir, baskı boyutunu (A4 / A3 / Masaüstü Stand A5) seçebilir,
 * seçilen boyuta göre optimize edilmiş afişi yazdırabilir veya PDF olarak kaydedebilir,
 * ayrıca yüksek çözünürlüklü görseli doğrudan cihazına indirebilir.
 */
export function StorePosterSection({ storeCode, storeName }: StorePosterSectionProps) {
  const [selectedSizeId, setSelectedSizeId] = useState<PosterSize['id']>('a4');
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);

  const selectedSize = useMemo(
    () => POSTER_SIZES.find((size) => size.id === selectedSizeId) ?? POSTER_SIZES[0],
    [selectedSizeId]
  );

  const checkinUrl = useMemo(() => {
    return buildCheckinUrl(storeCode);
  }, [storeCode]);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!storeCode) return;
    let cancelled = false;
    renderPosterWithQr(checkinUrl)
      .then((url) => !cancelled && setPosterUrl(url))
      .catch(() => !cancelled && setError('Afiş QR kodu oluşturulamadı. Sayfayı yenileyip tekrar deneyin.'));
    return () => {
      cancelled = true;
    };
  }, [checkinUrl, storeCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(checkinUrl);
    } catch {
      const input = document.createElement('textarea');
      input.value = checkinUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  /** İndirilen dosya için okunabilir bir ad üretir. */
  const downloadFileName = useMemo(() => {
    const slug = (storeName || 'onkati')
      .toLocaleLowerCase('tr')
      .replace(/ç/g, 'c')
      .replace(/ğ/g, 'g')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ş/g, 's')
      .replace(/ü/g, 'u')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'onkati';
    return `${slug}-kasa-afisi-${selectedSize.id}.png`;
  }, [storeName, selectedSize.id]);

  /**
   * Seçilen boyutta yazdırma / PDF kaydetme akışını başlatır.
   * Gizli bir iframe kullanılır; başarısız olursa yeni sekme ile yeniden denenir.
   */
  const handlePrint = async () => {
    setError(null);
    setPreparing(true);

    if (!posterUrl) return;
    const html = buildPrintHtml(selectedSize, posterUrl);

    try {
      // Önceki yazdırma iframe'i varsa temizle
      if (printFrameRef.current?.parentNode) {
        printFrameRef.current.parentNode.removeChild(printFrameRef.current);
        printFrameRef.current = null;
      }

      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      document.body.appendChild(iframe);
      printFrameRef.current = iframe;

      const frameDoc = iframe.contentDocument;
      const frameWindow = iframe.contentWindow;

      if (!frameDoc || !frameWindow) {
        throw new Error('frame-unavailable');
      }

      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      await waitForImage(frameDoc);

      frameWindow.focus();
      frameWindow.print();

      // Yazdırma diyaloğu kapandıktan sonra iframe'i kaldır
      window.setTimeout(() => {
        if (printFrameRef.current?.parentNode) {
          printFrameRef.current.parentNode.removeChild(printFrameRef.current);
          printFrameRef.current = null;
        }
      }, 2000);
    } catch {
      // Yedek yol: yeni sekmede aç ve oradan yazdır
      try {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          setError(
            'Yazdırma penceresi açılamadı. Tarayıcınızdaki açılır pencere engelini kaldırıp tekrar deneyin veya afişi indirip yazdırın.'
          );
        } else {
          printWindow.document.open();
          printWindow.document.write(html);
          printWindow.document.close();
          await waitForImage(printWindow.document);
          printWindow.focus();
          printWindow.print();
        }
      } catch {
        setError('Afiş yazdırılamadı. Lütfen afişi indirip cihazınızdan yazdırmayı deneyin.');
      }
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-gray-800">Kasa Afişim ve QR Kodum</h2>

      <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
        {/* Ön izleme alanı */}
        <div className="bg-gradient-to-b from-primary-700 to-primary-800 px-4 py-5">
          <div className="mx-auto max-w-[280px] rounded-xl overflow-hidden bg-white shadow-2xl ring-4 ring-secondary-400/40">
            <img
              src={posterUrl || POSTER_IMAGE_SRC}
              alt="Onkatı kasa afişi ön izlemesi — Onkatı Puanlarınızı Alın, kare kodu okutun"
              className="w-full h-auto block"
              loading="lazy"
            />
          </div>
          <p className="mt-3 text-center text-[11px] text-primary-100/90 font-medium">
            Kasanıza asacağınız hazır afişin ön izlemesi
            {storeCode ? ` — Mağaza Kodu: ${storeCode}` : ''}
          </p>
        </div>

        <div className="p-5 space-y-4">
          {/* Baskı boyutu seçimi */}
          <div>
            <label
              htmlFor="poster-size-select"
              className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-2"
            >
              <Ruler className="w-4 h-4 text-emerald-600" />
              Baskı Boyutu
            </label>
            <select
              id="poster-size-select"
              value={selectedSizeId}
              onChange={(e) => {
                setSelectedSizeId(e.target.value as PosterSize['id']);
                setError(null);
              }}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-white text-sm text-gray-800 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition"
            >
              {POSTER_SIZES.map((size) => (
                <option key={size.id} value={size.id}>
                  {size.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-400 mt-1.5">{selectedSize.hint}</p>
          </div>

          {/* Yazdır / PDF butonu */}
          <button
            onClick={handlePrint}
            disabled={preparing || !posterUrl}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-emerald-200 transition"
          >
            {preparing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Printer className="w-5 h-5" />}
            Afişi İndir / Yazdır (PDF)
          </button>

          {/* Görseli doğrudan indirme */}
          <a
            href={posterUrl || undefined}
            download={downloadFileName}
            aria-disabled={!posterUrl}
            className="w-full py-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 flex items-center justify-center gap-2 transition"
          >
            <Download className="w-5 h-5" />
            Afiş Görselini İndir (PNG)
          </a>

          {/* NFC etiketi için kopyalanabilir bağlantı */}
          <div className="rounded-xl border border-primary-100 bg-primary-50 p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-gray-800 mb-2">
              <Nfc className="w-4 h-4 text-primary-700" />
              NFC Etiketi Bağlantısı
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={checkinUrl}
                onFocus={(e) => e.target.select()}
                aria-label="NFC etiketi bağlantısı"
                className="flex-1 min-w-0 px-3 py-2.5 rounded-lg border border-gray-200 bg-white text-xs font-mono text-gray-800"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 rounded-lg bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 flex items-center gap-1.5 transition"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-2">Bu bağlantıyı NFC etiketinize yazın; müşteri telefonunu dokundurunca puan talebi kasanıza düşer.</p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="text-xs text-red-700 font-medium">{error}</p>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800">
              Yazdırma ekranında <strong>Hedef</strong> olarak "PDF olarak kaydet" seçeneğini işaretlerseniz afiş
              PDF dosyası olarak cihazınıza iner. Kağıt boyutunu{' '}
              <strong>{selectedSize.label.split('—')[0].trim()}</strong> ve kenar boşluğunu{' '}
              <strong>Yok</strong> seçmeniz, afişin sayfayı tam doldurmasını sağlar.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
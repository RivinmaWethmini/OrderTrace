import type {
  ClarificationQuestion,
  ClarificationReplies,
  DeliveryDetails,
  OrderConflict,
  OrderLineItem,
  PaymentSlipExtraction,
} from '../../shared/types.ts';

const PRIORITY_RANK: Record<ClarificationQuestion['priority'], number> = {
  product: 1,
  quantity: 2,
  delivery: 3,
  payment: 4,
  fulfillment: 5,
};

/**
 * Minimum Clarification Engine
 *
 * Generates the smallest practical set of clarification questions required to
 * resolve ONLY outstanding unresolved uncertainties. Never re-asks fields
 * already explicitly answered in the conversation.
 */
export function generateMinimumClarifications(params: {
  items: OrderLineItem[];
  delivery: DeliveryDetails;
  payment: PaymentSlipExtraction;
  conflicts: OrderConflict[];
  calculatedTotalLkr: number;
  orderCancelled: boolean;
}): {
  questions: ClarificationQuestion[];
  replies: ClarificationReplies;
} {
  const { items, delivery, payment, conflicts, calculatedTotalLkr, orderCancelled } = params;

  if (orderCancelled) {
    return {
      questions: [],
      replies: {
        en: 'We have noted your cancellation request and will not dispatch this order. Please message us anytime if you would like to place a new order.',
        si: 'ඔබගේ ඇණවුම අවලංගු කිරීමේ ඉල්ලීම සටහන් කර ගත්තා. නැවත ඇණවුමක් කිරීමට අවශ්‍ය නම් ඕනෑම වේලාවක පණිවිඩයක් එවන්න.',
        singlish: 'Oyage order cancel request eka note karagaththa. Ayeth order ekak danna one nam onema welawaka message ekak danna.',
        ta: 'உங்கள் ஆர்டர் ரத்து கோரிக்கையை குறித்துக் கொண்டோம். புதிய ஆர்டர் செய்ய எப்போது வேண்டுமானாலும் எங்களுக்கு செய்தி அனுப்பவும்.',
      },
    };
  }

  const questions: ClarificationQuestion[] = [];
  const seenFields = new Set<string>();
  const unresolved = conflicts.filter((c) => !c.resolved);

  const pushUnique = (q: ClarificationQuestion) => {
    if (!seenFields.has(q.field)) {
      seenFields.add(q.field);
      questions.push(q);
    }
  };

  for (const conflict of unresolved) {
    switch (conflict.category) {
      case 'unavailable_product':
      case 'unconfirmed_substitution':
      case 'incorrect_product_reference': {
        const item = items.find((i) => i.id === conflict.relatedItemId);
        const label = item?.rawProductName || 'the requested item';
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'product',
          field: `product:${conflict.relatedItemId || 'general'}`,
          reason: conflict.title,
          questionEn: `Could you please confirm which catalogue item you meant for "${label}"?`,
          questionSi: `"${label}" සඳහා ඔබට අවශ්‍ය නිවැරදි භාණ්ඩය කුමක්දැයි තහවුරු කරන්න පුළුවන්ද?`,
          questionSinglish: `"${label}" kiyala adahas kale mona catalogue item ekada kiyala poddak confirm karanna puluwanda?`,
          questionTa: `"${label}" என்பதற்கு நீங்கள் விரும்பும் சரியான பொருளை உறுதிப்படுத்த முடியுமா?`,
        });
        break;
      }

      case 'ambiguous_modification': {
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'product',
          field: 'ambiguousItem',
          reason: conflict.title,
          questionEn:
            'Could you clarify which specific item your latest change applies to?',
          questionSi:
            'ඔබගේ අවසන් වෙනස් කිරීම අදාළ වන්නේ කුමන භාණ්ඩයටදැයි පැහැදිලි කරන්න පුළුවන්ද?',
          questionSinglish:
            'Oyage anthima change eka adala wenne mona item ekatada kiyala poddak clear karanna puluwanda?',
          questionTa:
            'உங்கள் கடைசி மாற்றம் எந்தப் பொருளுக்குப் பொருந்தும் என்பதை தெளிவுபடுத்த முடியுமா?',
        });
        break;
      }

      case 'conflicting_size': {
        const item = items.find((i) => i.id === conflict.relatedItemId);
        const label = item?.matchedProductName || item?.rawProductName || 'this item';
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'product',
          field: `size:${conflict.relatedItemId || 'general'}`,
          reason: conflict.title,
          questionEn: `Which available size would you like for ${label}?`,
          questionSi: `${label} සඳහා ඔබට අවශ්‍ය නිවැරදි ප්‍රමාණය (size) කුමක්ද?`,
          questionSinglish: `${label} ekata oyata one correct size eka mokakda?`,
          questionTa: `${label} க்கு நீங்கள் விரும்பும் அளவு (size) எது?`,
        });
        break;
      }

      case 'unclear_colour': {
        const item = items.find((i) => i.id === conflict.relatedItemId);
        const label = item?.matchedProductName || item?.rawProductName || 'this item';
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'product',
          field: `colour:${conflict.relatedItemId || 'general'}`,
          reason: conflict.title,
          questionEn: `Which exact colour would you prefer for ${label}?`,
          questionSi: `${label} සඳහා ඔබ කැමති නිශ්චිත වර්ණය කුමක්ද?`,
          questionSinglish: `${label} ekata oyata one exact colour eka mokakda?`,
          questionTa: `${label} க்கு நீங்கள் விரும்பும் நிறம் எது?`,
        });
        break;
      }

      case 'conflicting_quantity':
      case 'insufficient_stock': {
        const item = items.find((i) => i.id === conflict.relatedItemId);
        const label = item?.matchedProductName || item?.rawProductName || 'your item';
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'quantity',
          field: `quantity:${conflict.relatedItemId || 'general'}`,
          reason: conflict.title,
          questionEn:
            conflict.category === 'insufficient_stock'
              ? `${conflict.title}. Would you like to proceed with the available stock or wait for restock?`
              : `How many units of ${label} would you like to order?`,
          questionSi:
            conflict.category === 'insufficient_stock'
              ? `${conflict.title}. දැනට ඇති තොගය එවන්නද නැතිනම් නව තොග එනතුරු රැඳී සිටින්නද?`
              : `${label} ඒකක කීයක් ඔබට අවශ්‍යද?`,
          questionSinglish:
            conflict.category === 'insufficient_stock'
              ? `${conflict.title}. Danata thiyena stock eka ewannada naththam restock wenakam innada?`
              : `${label} units keeyak oyata oneda?`,
          questionTa:
            conflict.category === 'insufficient_stock'
              ? `${conflict.title}. தற்போது உள்ள அளவை அனுப்பலாமா அல்லது மறு இருப்புக்காக காத்திருக்கலாமா?`
              : `${label} எத்தனை எண்ணிக்கை வேண்டும்?`,
        });
        break;
      }

      case 'incomplete_delivery_address': {
        const cityNote = delivery.city ? ` in ${delivery.city}` : '';
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'delivery',
          field: 'fullAddress',
          reason: conflict.title,
          questionEn: `Could you please share your complete street address${cityNote} for courier delivery?`,
          questionSi: `බෙදාහැරීම සඳහා ඔබගේ සම්පූර්ණ ලිපිනය${delivery.city ? ` (${delivery.city})` : ''} එවන්න පුළුවන්ද?`,
          questionSinglish: `Delivery ekata oyage complete street address eka${cityNote} ewanna puluwanda?`,
          questionTa: `டெலிவரிக்கான உங்கள் முழு வீதி முகவரியை${delivery.city ? ` (${delivery.city})` : ''} பகிர முடியுமா?`,
        });
        break;
      }

      case 'price_inconsistency': {
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'payment',
          field: 'priceConfirmation',
          reason: conflict.title,
          questionEn: `Please note our updated catalogue total is LKR ${calculatedTotalLkr.toLocaleString()} (including delivery). Would you like us to proceed at this price?`,
          questionSi: `අපගේ වත්මන් නාමාවලි මිල අනුව මුළු මුදල රු. ${calculatedTotalLkr.toLocaleString()} වේ (බෙදාහැරීම ඇතුළුව). මෙම මිලට ඇණවුම තහවුරු කරන්නද?`,
          questionSinglish: `Ape current catalogue price anuwa delivery ekka total eka LKR ${calculatedTotalLkr.toLocaleString()} wenawa. Me price ekata order eka confirm karannada?`,
          questionTa: `எங்கள் தற்போதைய பட்டியல் விலையின்படி டெலிவரியுடன் மொத்த தொகை LKR ${calculatedTotalLkr.toLocaleString()} ஆகும். இந்த விலையில் தொடரலாமா?`,
        });
        break;
      }

      case 'missing_payment_info': {
        if (payment.status === 'amount_mismatch' && payment.amountLkr !== null) {
          const diff = calculatedTotalLkr - payment.amountLkr;
          pushUnique({
            id: `clar-${conflict.id}`,
            priority: 'payment',
            field: 'paymentBalance',
            reason: conflict.title,
            questionEn:
              diff > 0
                ? `We received your slip showing LKR ${payment.amountLkr.toLocaleString()}, while the verified order total is LKR ${calculatedTotalLkr.toLocaleString()}. Could you confirm how you will settle the remaining LKR ${diff.toLocaleString()}?`
                : `Your slip shows LKR ${payment.amountLkr.toLocaleString()} against the verified total of LKR ${calculatedTotalLkr.toLocaleString()}. Please confirm how you would like us to handle the LKR ${Math.abs(diff).toLocaleString()} difference.`,
            questionSi: `ඔබ එවූ රිසිට්පතේ රු. ${payment.amountLkr.toLocaleString()} සඳහන් වුවද මුළු ඇණවුම් වටිනාකම රු. ${calculatedTotalLkr.toLocaleString()} වේ. වෙනස පියවන ආකාරය දන්වන්න පුළුවන්ද?`,
            questionSinglish: `Oyage bank slip eke LKR ${payment.amountLkr.toLocaleString()} thibunath verified total eka LKR ${calculatedTotalLkr.toLocaleString()} wenawa. Balance eka settle karana vidiya confirm karanna puluwanda?`,
            questionTa: `உங்கள் ரசீதில் LKR ${payment.amountLkr.toLocaleString()} உள்ளது, ஆனால் மொத்த தொகை LKR ${calculatedTotalLkr.toLocaleString()} ஆகும். வித்தியாசத்தை எவ்வாறு சரிசெய்வது என்பதை தெரிவிக்கவும்.`,
          });
        } else {
          pushUnique({
            id: `clar-${conflict.id}`,
            priority: 'payment',
            field: 'paymentMethod',
            reason: conflict.title,
            questionEn: `Would you prefer Cash on Delivery or a bank transfer${calculatedTotalLkr > 0 ? ` (total LKR ${calculatedTotalLkr.toLocaleString()})` : ''}?`,
            questionSi: `මුදල් ගෙවීම Cash on Delivery ද බැංකු තැන්පතුවක් ද${calculatedTotalLkr > 0 ? ` (මුළු මුදල රු. ${calculatedTotalLkr.toLocaleString()})` : ''}?`,
            questionSinglish: `Payment eka Cash on Delivery da bank transfer da karanne${calculatedTotalLkr > 0 ? ` (total LKR ${calculatedTotalLkr.toLocaleString()})` : ''}?`,
            questionTa: `பணம் செலுத்தும் முறை Cash on Delivery அல்லது வங்கி பரிமாற்றமா${calculatedTotalLkr > 0 ? ` (மொத்தம் LKR ${calculatedTotalLkr.toLocaleString()})` : ''}?`,
          });
        }
        break;
      }

      case 'duplicate_order_candidate': {
        pushUnique({
          id: `clar-${conflict.id}`,
          priority: 'fulfillment',
          field: 'duplicateCheck',
          reason: conflict.title,
          questionEn:
            'We noticed a very similar recent order from you. Is this an additional order or a repeat message for the same order?',
          questionSi:
            'මෙයට සමාන ඇණවුමක් මීට පෙරද සටහන් වී ඇත. මෙය අමතර ඇණවුමක්ද නැතිනම් පෙර ඇණවුමමදැයි තහවුරු කරන්න පුළුවන්ද?',
          questionSinglish:
            'Me wage similar order ekak kalinuth thibuna — meka aluth extra order ekakda naththam kalin order ekamada kiyala confirm karanna puluwanda?',
          questionTa:
            'இதே போன்ற முந்தைய ஆர்டர் ஒன்று உள்ளது. இது கூடுதல் ஆர்டரா அல்லது அதே ஆர்டரா என்பதை உறுதிப்படுத்த முடியுமா?',
        });
        break;
      }
    }
  }

  // Only ask for phone if missing and not already present
  if (!delivery.phone && questions.length < 4) {
    pushUnique({
      id: 'clar-phone-missing',
      priority: 'delivery',
      field: 'phone',
      reason: 'Courier contact number missing',
      questionEn: 'Could you also share a contact phone number for the delivery rider?',
      questionSi: 'බෙදාහැරීමේ නියෝජිතයාට ඇමතීම සඳහා දුරකථන අංකයක් දෙන්න පුළුවන්ද?',
      questionSinglish: 'Delivery rider ta call karanna oyage phone number ekath ewanna puluwanda?',
      questionTa: 'டெலிவரி நபர் தொடர்பு கொள்ள உங்கள் தொலைபேசி எண்ணை பகிர முடியுமா?',
    });
  }

  questions.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const greetingName = delivery.recipientName ? ` ${delivery.recipientName.split(' ')[0]}` : '';

  if (questions.length === 0) {
    return {
      questions: [],
      replies: {
        en: `Hi${greetingName}, we have all details needed to review your order draft (total LKR ${calculatedTotalLkr.toLocaleString()}). Thank you!`,
        si: `ආයුබෝවන්${greetingName}, ඔබගේ ඇණවුම සඳහා අවශ්‍ය සියලුම විස්තර ලැබී ඇත (මුළු මුදල රු. ${calculatedTotalLkr.toLocaleString()}). ස්තූතියි!`,
        singlish: `Hi${greetingName}, oyage order eka review karanna awashya okkoma details labuna (total LKR ${calculatedTotalLkr.toLocaleString()}). Thank you!`,
        ta: `வணக்கம்${greetingName}, உங்கள் ஆர்டருக்கான அனைத்து விவரங்களும் கிடைத்துள்ளன (மொத்தம் LKR ${calculatedTotalLkr.toLocaleString()}). நன்றி!`,
      },
    };
  }

  const formatList = (lines: string[]) =>
    lines.map((l, idx) => `(${idx + 1}) ${l}`).join(' ');

  return {
    questions,
    replies: {
      en: `Hi${greetingName}, thank you for your order. Before we confirm your draft, could you please clarify: ${formatList(questions.map((q) => q.questionEn))} Thank you!`,
      si: `ආයුබෝවන්${greetingName}, ඔබගේ ඇණවුමට ස්තූතියි. ඇණවුම තහවුරු කිරීමට පෙර කරුණාකර පහත විස්තර දන්වන්න: ${formatList(questions.map((q) => q.questionSi))} ස්තූතියි!`,
      singlish: `Hi${greetingName}, oyage order ekata thank you. Order eka confirm karanna kalin me tika poddak clear karanna puluwanda: ${formatList(questions.map((q) => q.questionSinglish))} Thank you!`,
      ta: `வணக்கம்${greetingName}, உங்கள் ஆர்டருக்கு நன்றி. உறுதிப்படுத்துவதற்கு முன் கீழ்க்கண்டவற்றை தெளிவுபடுத்தவும்: ${formatList(questions.map((q) => q.questionTa))} நன்றி!`,
    },
  };
}

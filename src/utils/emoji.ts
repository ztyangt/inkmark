import type { InkMarkEmojiGroup, InkMarkEmojiItem } from '../types';
import { fileNameFromUrl } from './file';
import { safeImageUrl } from './image-block';

/** 与经典编辑器一致的表情表（字形 / 短码 / 名称） */
export interface EmojiEntry { glyph: string; code: string; name: string }

export const EMOJI_PICKER_DATA: EmojiEntry[] = [
  { glyph: "😄", code: "smile", name: "微笑" },
  { glyph: "😀", code: "grinning", name: "咧嘴" },
  { glyph: "😂", code: "joy", name: "笑哭" },
  { glyph: "😆", code: "laughing", name: "大笑" },
  { glyph: "😅", code: "sweat_smile", name: "流汗笑" },
  { glyph: "😉", code: "wink", name: "眨眼" },
  { glyph: "😊", code: "blush", name: "脸红" },
  { glyph: "😍", code: "heart_eyes", name: "爱心眼" },
  { glyph: "🤔", code: "thinking", name: "思考" },
  { glyph: "😐", code: "neutral_face", name: "无语" },
  { glyph: "🙂", code: "slightly_smiling_face", name: "微笑" },
  { glyph: "😏", code: "smirk", name: "得意" },
  { glyph: "😋", code: "yum", name: "好吃" },
  { glyph: "😛", code: "stuck_out_tongue", name: "吐舌" },
  { glyph: "😎", code: "sunglasses", name: "墨镜" },
  { glyph: "🤓", code: "nerd_face", name: "书呆子" },
  { glyph: "🥳", code: "partying_face", name: "派对" },
  { glyph: "🥰", code: "smiling_face_with_three_hearts", name: "花痴" },
  { glyph: "🤫", code: "shushing_face", name: "嘘" },
  { glyph: "🤷", code: "shrug", name: "耸肩" },
  { glyph: "😕", code: "confused", name: "困惑" },
  { glyph: "🙃", code: "upside_down_face", name: "倒脸" },
  { glyph: "😢", code: "cry", name: "哭" },
  { glyph: "😭", code: "sob", name: "大哭" },
  { glyph: "😡", code: "rage", name: "生气" },
  { glyph: "😱", code: "scream", name: "尖叫" },
  { glyph: "😨", code: "fearful", name: "害怕" },
  { glyph: "😰", code: "cold_sweat", name: "冷汗" },
  { glyph: "😞", code: "disappointed", name: "失望" },
  { glyph: "😠", code: "angry", name: "生气" },
  { glyph: "😵", code: "dizzy_face", name: "晕" },
  { glyph: "😴", code: "sleeping", name: "睡觉" },
  { glyph: "💤", code: "zzz", name: "睡觉" },
  { glyph: "💩", code: "poop", name: "便便" },
  { glyph: "😷", code: "mask", name: "口罩" },
  { glyph: "🤖", code: "robot", name: "机器人" },
  { glyph: "👍", code: "thumbsup", name: "点赞" },
  { glyph: "👎", code: "thumbsdown", name: "点踩" },
  { glyph: "👍", code: "+1", name: "点赞" },
  { glyph: "👎", code: "-1", name: "点踩" },
  { glyph: "👏", code: "clap", name: "鼓掌" },
  { glyph: "🙏", code: "pray", name: "祈祷" },
  { glyph: "💪", code: "muscle", name: "肌肉" },
  { glyph: "👋", code: "wave", name: "挥手" },
  { glyph: "👌", code: "ok_hand", name: "好的" },
  { glyph: "☝️", code: "point_up", name: "向上指" },
  { glyph: "👇", code: "point_down", name: "向下指" },
  { glyph: "👈", code: "point_left", name: "向左指" },
  { glyph: "👉", code: "point_right", name: "向右指" },
  { glyph: "🙌", code: "raised_hands", name: "举手" },
  { glyph: "🤝", code: "handshake", name: "握手" },
  { glyph: "✊", code: "fist", name: "拳头" },
  { glyph: "👊", code: "punch", name: "出拳" },
  { glyph: "👐", code: "open_hands", name: "张开手" },
  { glyph: "✋", code: "raised_hand", name: "举手" },
  { glyph: "❤️", code: "heart", name: "心" },
  { glyph: "💔", code: "broken_heart", name: "心碎" },
  { glyph: "💕", code: "two_hearts", name: "两颗心" },
  { glyph: "💖", code: "sparkling_heart", name: "闪亮的心" },
  { glyph: "💗", code: "heartpulse", name: "心跳" },
  { glyph: "💘", code: "cupid", name: "丘比特" },
  { glyph: "💙", code: "blue_heart", name: "蓝心" },
  { glyph: "💚", code: "green_heart", name: "绿心" },
  { glyph: "💛", code: "yellow_heart", name: "黄心" },
  { glyph: "💜", code: "purple_heart", name: "紫心" },
  { glyph: "🧡", code: "orange_heart", name: "橙心" },
  { glyph: "✨", code: "sparkles", name: "闪光" },
  { glyph: "⭐", code: "star", name: "星星" },
  { glyph: "🌟", code: "star2", name: "闪星" },
  { glyph: "💫", code: "dizzy", name: "眩晕" },
  { glyph: "💥", code: "boom", name: "爆炸" },
  { glyph: "💥", code: "collision", name: "碰撞" },
  { glyph: "🔥", code: "fire", name: "火" },
  { glyph: "⚡", code: "zap", name: "闪电" },
  { glyph: "✅", code: "white_check_mark", name: "对勾" },
  { glyph: "✔️", code: "heavy_check_mark", name: "对勾" },
  { glyph: "❌", code: "x", name: "叉" },
  { glyph: "⚠️", code: "warning", name: "警告" },
  { glyph: "⛔", code: "no_entry", name: "禁止" },
  { glyph: "❓", code: "question", name: "问号" },
  { glyph: "❗", code: "exclamation", name: "感叹号" },
  { glyph: "💯", code: "100", name: "满分" },
  { glyph: "🆗", code: "ok", name: "OK" },
  { glyph: "🆘", code: "sos", name: "求救" },
  { glyph: "🎉", code: "tada", name: "庆祝" },
  { glyph: "🚀", code: "rocket", name: "火箭" },
  { glyph: "🎁", code: "gift", name: "礼物" },
  { glyph: "🎈", code: "balloon", name: "气球" },
  { glyph: "🏆", code: "trophy", name: "奖杯" },
  { glyph: "🏅", code: "medal_sports", name: "奖牌" },
  { glyph: "👑", code: "crown", name: "皇冠" },
  { glyph: "💡", code: "bulb", name: "灯泡" },
  { glyph: "📝", code: "memo", name: "备忘录" },
  { glyph: "✏️", code: "pencil2", name: "铅笔" },
  { glyph: "📖", code: "book", name: "书" },
  { glyph: "📚", code: "books", name: "书" },
  { glyph: "🔖", code: "bookmark", name: "书签" },
  { glyph: "📌", code: "pushpin", name: "图钉" },
  { glyph: "📎", code: "paperclip", name: "回形针" },
  { glyph: "🔗", code: "link", name: "链接" },
  { glyph: "🔒", code: "lock", name: "锁" },
  { glyph: "🔑", code: "key", name: "钥匙" },
  { glyph: "🔍", code: "mag", name: "放大镜" },
  { glyph: "💻", code: "computer", name: "电脑" },
  { glyph: "☎️", code: "phone", name: "手机" },
  { glyph: "📷", code: "camera", name: "相机" },
  { glyph: "📺", code: "tv", name: "电视" },
  { glyph: "⌛", code: "hourglass", name: "沙漏" },
  { glyph: "💰", code: "moneybag", name: "钱袋" },
  { glyph: "💳", code: "credit_card", name: "信用卡" },
  { glyph: "✉️", code: "envelope", name: "信封" },
  { glyph: "📦", code: "package", name: "包裹" },
  { glyph: "📆", code: "calendar", name: "日历" },
  { glyph: "📈", code: "chart_with_upwards_trend", name: "图表" },
  { glyph: "💼", code: "briefcase", name: "公文包" },
  { glyph: "🔨", code: "hammer", name: "锤子" },
  { glyph: "🔧", code: "wrench", name: "扳手" },
  { glyph: "⚙️", code: "gear", name: "齿轮" },
  { glyph: "🔬", code: "microscope", name: "显微镜" },
  { glyph: "🔭", code: "telescope", name: "望远镜" },
  { glyph: "🧪", code: "test_tube", name: "试管" },
  { glyph: "🧬", code: "dna", name: "DNA" },
  { glyph: "💊", code: "pill", name: "药" },
  { glyph: "💉", code: "syringe", name: "注射器" },
  { glyph: "🎨", code: "art", name: "艺术" },
  { glyph: "☀️", code: "sunny", name: "太阳" },
  { glyph: "☁️", code: "cloud", name: "云" },
  { glyph: "☔", code: "umbrella", name: "伞" },
  { glyph: "❄️", code: "snowflake", name: "雪花" },
  { glyph: "🌈", code: "rainbow", name: "彩虹" },
  { glyph: "🌏", code: "earth_asia", name: "地球" },
  { glyph: "🌔", code: "moon", name: "月亮" },
  { glyph: "🌠", code: "stars", name: "星星" },
  { glyph: "🌊", code: "ocean", name: "海洋" },
  { glyph: "⛰️", code: "mountain", name: "山" },
  { glyph: "🌅", code: "sunrise", name: "日出" },
  { glyph: "🌆", code: "city_sunset", name: "城市" },
  { glyph: "🌌", code: "milky_way", name: "银河" },
  { glyph: "🐶", code: "dog", name: "狗" },
  { glyph: "🐱", code: "cat", name: "猫" },
  { glyph: "🐭", code: "mouse", name: "老鼠" },
  { glyph: "🐹", code: "hamster", name: "仓鼠" },
  { glyph: "🐰", code: "rabbit", name: "兔子" },
  { glyph: "🦊", code: "fox_face", name: "狐狸" },
  { glyph: "🐻", code: "bear", name: "熊" },
  { glyph: "🐼", code: "panda_face", name: "熊猫" },
  { glyph: "🐨", code: "koala", name: "考拉" },
  { glyph: "🐯", code: "tiger", name: "老虎" },
  { glyph: "🦁", code: "lion", name: "狮子" },
  { glyph: "🐮", code: "cow", name: "牛" },
  { glyph: "🐷", code: "pig", name: "猪" },
  { glyph: "🐸", code: "frog", name: "青蛙" },
  { glyph: "🐒", code: "monkey", name: "猴子" },
  { glyph: "🐔", code: "chicken", name: "鸡" },
  { glyph: "🐧", code: "penguin", name: "企鹅" },
  { glyph: "🐦", code: "bird", name: "鸟" },
  { glyph: "🦆", code: "duck", name: "鸭子" },
  { glyph: "🦅", code: "eagle", name: "鹰" },
  { glyph: "🦉", code: "owl", name: "猫头鹰" },
  { glyph: "🦄", code: "unicorn", name: "独角兽" },
  { glyph: "🐝", code: "bee", name: "蜜蜂" },
  { glyph: "🐛", code: "bug", name: "虫子" },
  { glyph: "🦋", code: "butterfly", name: "蝴蝶" },
  { glyph: "🐌", code: "snail", name: "蜗牛" },
  { glyph: "🐍", code: "snake", name: "蛇" },
  { glyph: "🐢", code: "turtle", name: "乌龟" },
  { glyph: "🐟", code: "fish", name: "鱼" },
  { glyph: "🐬", code: "dolphin", name: "海豚" },
  { glyph: "🐳", code: "whale", name: "鲸鱼" },
  { glyph: "🦈", code: "shark", name: "鲨鱼" },
  { glyph: "🐙", code: "octopus", name: "章鱼" },
  { glyph: "🦀", code: "crab", name: "螃蟹" },
  { glyph: "🦐", code: "shrimp", name: "虾" },
  { glyph: "🍎", code: "apple", name: "苹果" },
  { glyph: "🍏", code: "green_apple", name: "青苹果" },
  { glyph: "🍐", code: "pear", name: "梨" },
  { glyph: "🍊", code: "tangerine", name: "橘子" },
  { glyph: "🍋", code: "lemon", name: "柠檬" },
  { glyph: "🍒", code: "cherries", name: "樱桃" },
  { glyph: "🍇", code: "grapes", name: "葡萄" },
  { glyph: "🍉", code: "watermelon", name: "西瓜" },
  { glyph: "🍓", code: "strawberry", name: "草莓" },
  { glyph: "🍑", code: "peach", name: "桃子" },
  { glyph: "🍈", code: "melon", name: "甜瓜" },
  { glyph: "🍌", code: "banana", name: "香蕉" },
  { glyph: "🍍", code: "pineapple", name: "菠萝" },
  { glyph: "🥭", code: "mango", name: "芒果" },
  { glyph: "🍕", code: "pizza", name: "披萨" },
  { glyph: "🍔", code: "hamburger", name: "汉堡" },
  { glyph: "🍟", code: "fries", name: "薯条" },
  { glyph: "🌭", code: "hotdog", name: "热狗" },
  { glyph: "🥪", code: "sandwich", name: "三明治" },
  { glyph: "🌮", code: "taco", name: "墨西哥卷" },
  { glyph: "🌯", code: "burrito", name: "卷饼" },
  { glyph: "🍜", code: "ramen", name: "拉面" },
  { glyph: "🍝", code: "spaghetti", name: "意大利面" },
  { glyph: "🍚", code: "rice", name: "米饭" },
  { glyph: "🍣", code: "sushi", name: "寿司" },
  { glyph: "🍱", code: "bento", name: "便当" },
  { glyph: "🍛", code: "curry", name: "咖喱" },
  { glyph: "🥚", code: "egg", name: "鸡蛋" },
  { glyph: "🍞", code: "bread", name: "面包" },
  { glyph: "🍰", code: "cake", name: "蛋糕" },
  { glyph: "🎂", code: "birthday", name: "生日" },
  { glyph: "🧁", code: "cupcake", name: "纸杯蛋糕" },
  { glyph: "🍫", code: "chocolate_bar", name: "巧克力" },
  { glyph: "🍬", code: "candy", name: "糖果" },
  { glyph: "🍭", code: "lollipop", name: "棒棒糖" },
  { glyph: "☕", code: "coffee", name: "咖啡" },
  { glyph: "🍵", code: "tea", name: "茶" },
  { glyph: "🍺", code: "beer", name: "啤酒" },
  { glyph: "🍻", code: "beers", name: "啤酒" },
  { glyph: "🍷", code: "wine_glass", name: "红酒" },
  { glyph: "🍸", code: "cocktail", name: "鸡尾酒" },
  { glyph: "🍹", code: "tropical_drink", name: "热带饮料" },
  { glyph: "⚽", code: "soccer", name: "足球" },
  { glyph: "🏀", code: "basketball", name: "篮球" },
  { glyph: "🏈", code: "football", name: "橄榄球" },
  { glyph: "⚾", code: "baseball", name: "棒球" },
  { glyph: "🎾", code: "tennis", name: "网球" },
  { glyph: "🎱", code: "8ball", name: "台球" },
  { glyph: "🎯", code: "dart", name: "飞镖" },
  { glyph: "🎮", code: "video_game", name: "游戏" },
  { glyph: "🎵", code: "musical_note", name: "音乐" },
  { glyph: "🎶", code: "notes", name: "音乐" },
  { glyph: "🎧", code: "headphones", name: "耳机" },
  { glyph: "🎸", code: "guitar", name: "吉他" },
  { glyph: "🎤", code: "microphone", name: "麦克风" },
  { glyph: "🚗", code: "car", name: "汽车" },
  { glyph: "🚕", code: "taxi", name: "出租车" },
  { glyph: "🚌", code: "bus", name: "公交" },
  { glyph: "🚓", code: "police_car", name: "警车" },
  { glyph: "🚑", code: "ambulance", name: "救护车" },
  { glyph: "🚒", code: "fire_engine", name: "消防车" },
  { glyph: "🚲", code: "bike", name: "自行车" },
  { glyph: "🏍️", code: "motorcycle", name: "摩托车" },
  { glyph: "✈️", code: "airplane", name: "飞机" },
  { glyph: "🚁", code: "helicopter", name: "直升机" },
  { glyph: "🚋", code: "train", name: "火车" },
  { glyph: "🚢", code: "ship", name: "船" },
  { glyph: "⛵", code: "boat", name: "小船" },
  { glyph: "⚓", code: "anchor", name: "锚" },
  { glyph: "⛽", code: "fuelpump", name: "加油站" },
  { glyph: "🚧", code: "construction", name: "施工" },
  { glyph: "🏠", code: "house", name: "房子" },
  { glyph: "🏢", code: "office", name: "办公室" },
  { glyph: "🏥", code: "hospital", name: "医院" },
  { glyph: "🏦", code: "bank", name: "银行" },
  { glyph: "🏨", code: "hotel", name: "酒店" },
  { glyph: "🏫", code: "school", name: "学校" },
  { glyph: "⛪", code: "church", name: "教堂" },
  { glyph: "⛺", code: "tent", name: "帐篷" },
  { glyph: "🏞️", code: "national_park", name: "公园" },
  { glyph: "🏁", code: "checkered_flag", name: "终点" },
];

export const EMOJI_BY_CODE: Record<string, string> = Object.fromEntries(
  EMOJI_PICKER_DATA.map((e) => [e.code, e.glyph]),
);

export const EMOJI_ENTRY_BY_CODE: Record<string, EmojiEntry> = Object.fromEntries(
  EMOJI_PICKER_DATA.map((e) => [e.code, e]),
);

/* ------------------------------------------------------------------ */
/* 表情指令语法（健壮、避免 :shortcode: 冒号冲突）                         */
/*   - 内置表情：@emoji[smile]                                         */
/*   - 图片表情：@emoji[开心](图片地址)                                  */
/*     地址含空格/括号/尖括号时可用 <地址> 包裹                          */
/* ------------------------------------------------------------------ */

export const EMOJI_DIRECTIVE_PREFIX = '@emoji[';

export interface ParsedEmojiDirective {
  kind: 'glyph' | 'image';
  /** 完整源码片段 */
  raw: string;
  /** `[]` 内的文本（已反转义） */
  label: string;
  /** 无障碍名称 / 图片 alt（内置表情为中文名，图片表情为 label） */
  name: string;
  /** 相对调用位置之前的结束偏移（不含） */
  end: number;
  /** 内置表情短码 */
  code?: string;
  /** 内置表情字形 */
  glyph?: string;
  /** 图片表情清洗后的地址 */
  url?: string;
}

const EMOJI_IMAGE_HINT_RE = /^(?:https?:|data:image\/|blob:|\/|\.{1,2}\/)/i;
const EMOJI_IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)(?:\?.*)?$/i;

function looksLikeImageUrl(url: string): boolean {
  return EMOJI_IMAGE_HINT_RE.test(url) || EMOJI_IMAGE_EXT_RE.test(url);
}

function escapeEmojiLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\]/g, '\\]');
}

/** 判断 index 处字符是否被前置反斜杠转义（奇数个 `\`） */
export function isEscapedAt(source: string, index: number): boolean {
  if (index <= 0) return false;
  let count = 0;
  for (let i = index - 1; i >= 0 && source[i] === '\\'; i--) count++;
  return count % 2 === 1;
}

/**
 * 从 `pos` 处解析 `@emoji[...]` 或 `@emoji[...](图片地址)`。
 * - 标签支持 `\]` / `\\` 转义，不允许换行；
 * - 括号紧随 `]` 之后才算图片地址；地址支持 `<...>` 包裹；
 * - 内置短码后紧跟普通括号文本（非图片地址样式）时只渲染表情本身，不吞掉括号；
 * - 未知短码 / 非法或不安全地址返回 null（保留原始文本）。
 */
export function parseEmojiDirectiveAt(src: string, pos: number, max = src.length): ParsedEmojiDirective | null {
  if (!src.startsWith(EMOJI_DIRECTIVE_PREFIX, pos)) return null;
  if (isEscapedAt(src, pos)) return null;
  let i = pos + EMOJI_DIRECTIVE_PREFIX.length;
  let label = '';
  let closed = false;
  while (i < max) {
    const ch = src[i];
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '\\') {
      if (i + 1 >= max || src[i + 1] === '\n' || src[i + 1] === '\r') return null;
      label += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === ']') {
      closed = true;
      break;
    }
    label += ch;
    i++;
  }
  if (!closed) return null;
  const closeEnd = i + 1;
  const normalizedLabel = label.replace(/\s+/g, ' ').trim();
  if (!normalizedLabel) return null;
  const entry = EMOJI_ENTRY_BY_CODE[normalizedLabel];
  const glyphResult = (): ParsedEmojiDirective | null =>
    entry
      ? {
          kind: 'glyph',
          raw: src.slice(pos, closeEnd),
          label: normalizedLabel,
          name: entry.name,
          end: closeEnd,
          code: entry.code,
          glyph: entry.glyph,
        }
      : null;

  if (closeEnd < max && src[closeEnd] === '(') {
    let j = closeEnd + 1;
    while (j < max && (src[j] === ' ' || src[j] === '\t')) j++;
    let rawUrl = '';
    if (j < max && src[j] === '<') {
      const gt = src.indexOf('>', j + 1);
      if (gt < 0 || gt >= max) return glyphResult();
      const inner = src.slice(j + 1, gt);
      if (/[\r\n]/.test(inner)) return glyphResult();
      rawUrl = inner;
      j = gt + 1;
    } else {
      const startUrl = j;
      while (j < max && src[j] !== ')' && src[j] !== ' ' && src[j] !== '\t' && src[j] !== '\r' && src[j] !== '\n') j++;
      rawUrl = src.slice(startUrl, j);
    }
    while (j < max && (src[j] === ' ' || src[j] === '\t')) j++;
    if (j < max && src[j] === ')') {
      const url = safeImageUrl(rawUrl);
      if (url && (!entry || looksLikeImageUrl(url))) {
        return {
          kind: 'image',
          raw: src.slice(pos, j + 1),
          label: normalizedLabel,
          name: normalizedLabel,
          end: j + 1,
          url,
        };
      }
    }
    return glyphResult();
  }
  return glyphResult();
}

/** 内置表情编码为源码：`@emoji[smile]` */
export function buildEmojiMarkdown(code: string): string {
  return `${EMOJI_DIRECTIVE_PREFIX}${escapeEmojiLabel(code)}]`;
}


/* ------------------------------------------------------------------ */
/* 外部表情包（配置注入，全部按图片处理）                               */
/* ------------------------------------------------------------------ */

function isImageRef(value: string): boolean {
  return (
    /^(https?:|data:image\/|blob:|\/|\.\/|\.\.\/)/i.test(value) ||
    /\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?.*)?$/i.test(value)
  );
}

/**
 * 校验并规范化外部表情包分组：
 * - 非数组/非对象安全忽略；分组 id 缺失自动生成（`emoji-group-N`），重复 id 仅保留首个；
 * - 条目 url 经 safeImageUrl 清洗（拒绝 javascript:/vbscript:/非图片 data:），非法条目忽略；
 * - 名称为空时回退 code → 文件名 → 表情；空分组忽略；
 * - icon 为图片引用时同样清洗（非法则丢弃），其他文本/emoji 原样保留。
 */
export function normalizeEmojiGroups(raw: unknown): InkMarkEmojiGroup[] {
  if (!Array.isArray(raw)) return [];
  const groups: InkMarkEmojiGroup[] = [];
  const seenGroupIds = new Set<string>();
  raw.forEach((rawGroup, groupIndex) => {
    if (!rawGroup || typeof rawGroup !== 'object') return;
    const group = rawGroup as Partial<InkMarkEmojiGroup>;
    const id = (typeof group.id === 'string' ? group.id.trim() : '') || `emoji-group-${groupIndex + 1}`;
    if (seenGroupIds.has(id)) return;
    if (!Array.isArray(group.items)) return;
    const items: InkMarkEmojiItem[] = [];
    for (const rawItem of group.items) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Partial<InkMarkEmojiItem>;
      const url = typeof item.url === 'string' ? safeImageUrl(item.url) : '';
      if (!url) continue;
      const code = typeof item.code === 'string' ? item.code.trim().replace(/^:+|:+$/g, '') : '';
      const name =
        (typeof item.name === 'string' ? item.name.trim() : '') ||
        code ||
        fileNameFromUrl(url).replace(/\.[^.]+$/, '') ||
        '表情';
      const keywords = typeof item.keywords === 'string' ? item.keywords.trim() : '';
      items.push({ name, url, ...(code ? { code } : {}), ...(keywords ? { keywords } : {}) });
    }
    if (!items.length) return;
    const name = (typeof group.name === 'string' ? group.name.trim() : '') || id;
    let icon: string | undefined;
    if (typeof group.icon === 'string' && group.icon.trim()) {
      const rawIcon = group.icon.trim();
      if (isImageRef(rawIcon)) {
        icon = safeImageUrl(rawIcon) || undefined;
      } else if (/^[a-z][a-z0-9+.-]*:/i.test(rawIcon)) {
        // 非图片引用却带协议头（javascript:/vbscript:/data:text 等）直接丢弃
        icon = undefined;
      } else {
        icon = rawIcon;
      }
    }
    seenGroupIds.add(id);
    groups.push({ id, name, ...(icon ? { icon } : {}), items });
  });
  return groups;
}

/** 外部图片表情源码：`@emoji[名称](图片地址)`（地址含空格/括号/尖括号时使用 `<地址>` 包裹） */
export function buildEmojiImageMarkdown(item: Pick<InkMarkEmojiItem, 'name' | 'code' | 'url'>): string {
  const label = (item.name || item.code || '表情').replace(/[\r\n]+/g, ' ').trim() || '表情';
  const safeUrl = safeImageUrl(item.url || '').replace(/[\r\n]+/g, '');
  const urlPart = /[\s()<>]/.test(safeUrl) ? `<${safeUrl.replace(/>/g, '%3E')}>` : safeUrl;
  return `@emoji[${escapeEmojiLabel(label)}](${urlPart})`;
}

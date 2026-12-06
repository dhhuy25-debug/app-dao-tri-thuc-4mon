// Cấu hình 4 hòn đảo môn học, avatar nhân vật và các điểm mốc bản đồ — Thế Giới Đảo Tri Thức
import type { AvatarId, IslandId } from '../types/game.ts';

export interface IslandClientConfig {
  id: IslandId;
  orderNum: number;
  title: string;
  subjectName: string;
  themeTitle: string;
  mascotName: string;
  mascotGreeting: string;
  certificateTitle: string;
  description: string;
  imageUrl: string;
  accentHex: string;
  certBgHex: string;
  certBorderHex: string;
  mapPos: { x: number; y: number };
}

export const LOGIN_BACKDROP_URL = '/src/assets/images/login_world_backdrop_1796480203253.jpg';
export const TREASURE_GATE_IMAGE_URL = '/src/assets/images/treasure_gate_1796480205052.jpg';

export const HARBOR_START_POS = { x: 8, y: 54 };
export const TREASURE_GATE_POS = { x: 88, y: 48 };

export const ISLAND_CONFIGS: IslandClientConfig[] = [
  {
    id: 'math',
    orderNum: 1,
    title: 'Đảo Toán học',
    subjectName: 'Toán học',
    themeTitle: 'Vương quốc những con số',
    mascotName: 'Robot Thông Thái',
    mascotGreeting: 'Xin chào nhà thám hiểm! Hãy thả móc đào vàng và chinh phục 10 thử thách Toán học nhé!',
    certificateTitle: 'Nhà thám hiểm Toán học',
    description: 'Khám phá những ngọn núi hình học, cây số học và công trình hình khối cùng Robot Thông Thái.',
    imageUrl: '/src/assets/images/island_math_1796480203449.jpg',
    accentHex: '#D97706',
    certBgHex: '#FFFBEB',
    certBorderHex: '#D97706',
    mapPos: { x: 20, y: 44 },
  },
  {
    id: 'science',
    orderNum: 2,
    title: 'Đảo Khoa học',
    subjectName: 'Khoa học',
    themeTitle: 'Bí mật thiên nhiên',
    mascotName: 'Mèo Nhà Khoa Học',
    mascotGreeting: 'Meow! Ngắm bắn khinh khí cầu và chim đưa thư để giải mã bí mật tự nhiên nào!',
    certificateTitle: 'Nhà khoa học nhí',
    description: 'Thám hiểm phòng thí nghiệm, núi lửa, khu rừng xanh, hệ thống điện và các sinh vật kỳ thú.',
    imageUrl: '/src/assets/images/island_science_1796480203712.jpg',
    accentHex: '#059669',
    certBgHex: '#ECFDF5',
    certBorderHex: '#059669',
    mapPos: { x: 36, y: 30 },
  },
  {
    id: 'vietnamese',
    orderNum: 3,
    title: 'Đảo Tiếng Việt',
    subjectName: 'Tiếng Việt',
    themeTitle: 'Xứ sở ngôn từ',
    mascotName: 'Cú Mèo Trí Tuệ',
    mascotGreeting: 'Chào bạn nhỏ! Cùng thả câu ngọc trai và khám phá vẻ đẹp của Tiếng Việt giàu đẹp!',
    certificateTitle: 'Đại sứ ngôn từ',
    description: 'Bước vào thư viện kỳ diệu với những cuốn sách bay, chữ cái rực rỡ và cây bút thần kỳ.',
    imageUrl: '/src/assets/images/island_vietnamese_1796480887860.jpg',
    accentHex: '#0284C7',
    certBgHex: '#F0F9FF',
    certBorderHex: '#0284C7',
    mapPos: { x: 53, y: 58 },
  },
  {
    id: 'history_geo',
    orderNum: 4,
    title: 'Đảo Lịch sử – Địa lí',
    subjectName: 'Lịch sử – Địa lí',
    themeTitle: 'Dòng chảy thời gian & đất nước',
    mascotName: 'Bé Thám Hiểm Đất Việt',
    mascotGreeting: 'Xoay la bàn cổ, dong buồm qua các địa danh lịch sử và danh thắng nước Việt!',
    certificateTitle: 'Nhà sử học và địa lí nhí',
    description: 'Tìm hiểu bản đồ Việt Nam, di tích lịch sử, thành cổ, núi non và những dòng sông quê hương.',
    imageUrl: '/src/assets/images/island_history_geo_1796480894627.jpg',
    accentHex: '#B45309',
    certBgHex: '#FFF7ED',
    certBorderHex: '#C2410C',
    mapPos: { x: 70, y: 32 },
  },
];

export const ISLAND_BY_ID: Record<IslandId, IslandClientConfig> = {
  math: ISLAND_CONFIGS[0],
  science: ISLAND_CONFIGS[1],
  vietnamese: ISLAND_CONFIGS[2],
  history_geo: ISLAND_CONFIGS[3],
};

export const AVATAR_OPTIONS: Array<{ id: AvatarId; name: string }> = [
  { id: 'owl', name: 'Cú Mèo' },
  { id: 'fox', name: 'Cáo Nhí' },
  { id: 'cat', name: 'Mèo Khoa Học' },
  { id: 'corgi', name: 'Cún Corgi' },
];

export interface DesignDirection {
  id: string;
  number: string;
  name: string;
  category: string;
  description: string;
  colors: readonly string[];
  background: string;
  ink: string;
  accent: string;
  raised: boolean;
}

export const DESIGN_DIRECTIONS: readonly DesignDirection[] = [
  {
    id: 'neo-mint',
    number: '01',
    name: 'Мятный рельеф',
    category: 'Неоморфизм',
    description:
      'Тёплая керамика, мягкий мятный акцент и вдавленные поля. Самый спокойный и тактильный вариант.',
    colors: ['#e9e5dc', '#b8dcc9', '#245d4d', '#c6bfb1'],
    background: '#e9e5dc',
    ink: '#233d35',
    accent: '#b8dcc9',
    raised: true,
  },
  {
    id: 'neo-ice',
    number: '02',
    name: 'Ледяной фарфор',
    category: 'Неоморфизм',
    description:
      'Холодная светлая база, синие акценты и более чёткий рельеф. Воздушная версия с геометричным характером.',
    colors: ['#e5eaf0', '#b9cce4', '#28588e', '#c2cbd6'],
    background: '#e5eaf0',
    ink: '#21364b',
    accent: '#b9cce4',
    raised: true,
  },
  {
    id: 'palette-retro',
    number: '03',
    name: 'Darlington',
    category: 'Исходник + палитра',
    description:
      'Мята, медовый жёлтый, оранжевый и кофе из первого цветового референса. Сохраняет структуру исходного сайта.',
    colors: ['#accab2', '#e9a752', '#d44720', '#78614d'],
    background: '#eef2e9',
    ink: '#493b30',
    accent: '#d44720',
    raised: false,
  },
  {
    id: 'palette-fig',
    number: '04',
    name: 'Инжир и шампань',
    category: 'Исходник + палитра',
    description:
      'Шампань, розовый, винный и оливковый из второго референса. Те же компоненты с более камерной палитрой.',
    colors: ['#d1c791', '#f3d8ce', '#5e1104', '#7f8330'],
    background: '#faf1ed',
    ink: '#5e1104',
    accent: '#7f8330',
    raised: false,
  },
  {
    id: 'neo-retro',
    number: '05',
    name: 'Медовый поп',
    category: 'Неоморфизм + цвет',
    description:
      'Более яркий эксперимент: мятная навигация, медовые поверхности и выразительные оранжевые действия.',
    colors: ['#accab2', '#f2c477', '#d44720', '#554336'],
    background: '#e3d6bb',
    ink: '#3b4231',
    accent: '#d44720',
    raised: true,
  },
  {
    id: 'neo-fig',
    number: '06',
    name: 'Розовый бархат',
    category: 'Неоморфизм + цвет',
    description:
      'Объёмные розовые поверхности, винные кнопки и оливковые детали. Самый выразительный и необычный вариант.',
    colors: ['#f3d8ce', '#d1c791', '#5e1104', '#7f8330'],
    background: '#f3d8ce',
    ink: '#5e1104',
    accent: '#7f8330',
    raised: true,
  },
];

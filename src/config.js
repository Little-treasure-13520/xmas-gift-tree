/**
 * ============================================================
 *  圣诞礼物 · 个性化配置文件
 * ============================================================
 *  你不需要懂编程，只需要修改下面引号里的文字 / 路径即可。
 *  修改后保存，重新运行 `npm run build`（或刷新开发页面）就会生效。
 *
 *  · 收礼人 / 送礼人：recipient / sender
 *  · 照片：photos 数组。把照片放到 public/photos/ 目录，
 *    然后把 src 写成 'photos/你的文件名.jpg'（src 留空会自动生成精美示例图）。
 *    也可以直接在页面里点底部“回忆进度”，在“回忆相册”中上传照片。
 *  · 背景音乐：把 mp3 放到 public/music/，把 music.src 写成
 *    'music/你的音乐.mp3'。留空则使用内置的八音盒圣诞旋律，完全不依赖外链。
 *  · 所有 `{recipient}`、`{sender}` 会被自动替换成上面的名字。
 *  · 主题可选：'gold'（暖金圣诞）/ 'ice'（冰雪奇缘）/ 'pink'（粉色心动）。
 *  · 粒子数量：quality 填 'auto' 自动适配；也可填 'high' / 'medium' / 'low'。
 *  · 若想关闭隐藏结局，把 finale.enabled 改成 false。
 */

const config = {
  // ───────────── 名字与标题 ─────────────
  recipient: '珍珍',
  sender: '金圣',
  title: 'Merry Christmas',
  subtitle: 'For {recipient}',
  year: '2026',

  // ───────────── 开场动画文案 ─────────────
  opening: {
    line: '有一份圣诞礼物，正在等你打开',
    hint: '轻触，开启属于你的圣诞夜',
    skip: '跳过开场',
    loading: '正在点亮这片星光…',
  },

  // ───────────── 页面顶部 / 底部提示 ─────────────
  ui: {
    hint: '滑动旋转 · 双指缩放 · 轻触照片',
    hintDuration: 6500,
    idleDimAfter: 10000,
    progressLabel: '已经找到了 {found} / {total} 段回忆',
    progressDone: '所有回忆都被好好收藏了',
    musicOn: '关闭音乐',
    musicOff: '开启音乐',
    themeNext: '切换主题',
    fullscreen: '全屏',
    themes: {
      gold: '暖金圣诞',
      ice: '冰雪奇缘',
      pink: '粉色心动',
    },
  },

  // ───────────── 第一份礼物：一封写给你的信 ─────────────
  letter: {
    title: '一封写给你的信',
    envelopeTo: '致 {recipient}',
    sealText: '圣',
    tapHint: '轻触信封，展开这封信',
    greeting: '亲爱的珍珍：',
    paragraphs: [
      '见字如面。\n这一年过得很快，快到我还没来得及把每一件小事都记下来，冬天就又一次来到窗前。可每次回头，我总能看见你——在每一个普通的日子里，把生活照亮。',
      '谢谢你陪我走过的那些路：春天看过的花，夏天吹过的海风，秋天踩过的落叶，还有冬天一起等过的那场雪。它们看起来都不起眼，却是我这一年最珍贵的收藏。',
      '我一直觉得，回忆不该只放在相册里。它们应该像灯一样，被挂起来，被看见，在某个寒冷的夜晚，替我们记住那些温暖。',
      '所以今年，我把这一年的回忆，都挂在了这棵圣诞树上。每一张照片，都是我想对你说的话。',
      '圣诞快乐，我的珍珍。愿你许下的每个愿望，都有星星替你记得。',
    ],
    signature: '—— 永远爱你的 金圣',
    close: '收好这封信',
  },

  // ───────────── 树上的回忆照片 ─────────────
  // src 留空会使用程序生成的示例图；换成自己的照片即可（保持原图比例，不会拉伸）。
  photos: [
    {
      src: '',
      date: '2026.01.18',
      title: '初雪与路灯',
      text: '那天雪下得很突然。你伸出手去接，雪花落在你睫毛上，你笑着说，这就是今年冬天的第一份礼物。',
    },
    {
      src: '',
      date: '2026.02.14',
      title: '玫瑰与晚风',
      text: '花店门口的路灯把影子拉得很长。你抱着花，说比起玫瑰，更喜欢和我一起走这段回家的路。',
    },
    {
      src: '',
      date: '2026.04.06',
      title: '春天来看海',
      text: '海风还有点凉，你把围巾分了我一半。浪声很大，我却听清了你说的每一句话。',
    },
    {
      src: '',
      date: '2026.06.01',
      title: '夏夜的萤火',
      text: '我们在山脚下等到天黑。第一只萤火虫亮起来的时候，你小声说：嘘，别吵到它们。',
    },
    {
      src: '',
      date: '2026.08.20',
      title: '日落之前',
      text: '爬到山顶时太阳正好落下。整片天空都被染成金色，你逆着光回头，我把那一秒偷偷按下了快门。',
    },
    {
      src: '',
      date: '2026.10.05',
      title: '一地银杏',
      text: '你踩着满地金黄，说秋天原来是会发光的。风吹过来，叶子落在你肩上，我没有告诉你就这样看着。',
    },
    {
      src: '',
      date: '2026.12.02',
      title: '一起挂灯',
      text: '我们把小彩灯绕了又绕，缠成一团。你笑得直不起腰，最后我们决定——就这样也挺好看。',
    },
    {
      src: '',
      date: '2026.12.14',
      title: '这一年的我们',
      text: '原来一年可以装下这么多瞬间。谢谢你，愿意成为我每一段回忆里，最温暖的那一部分。',
    },
  ],

  // ───────────── 照片相册界面 ─────────────
  album: {
    autoplayInterval: 6500,
    close: '回到圣诞树',
    prev: '上一张',
    next: '下一张',
    autoplay: '自动播放',
    stopAutoplay: '暂停播放',
    viewed: '这段回忆被点亮了',
    starHint: '轻触背景，让照片回到树上',
    addTitle: '添加一张回忆',
    addPhoto: '选择照片',
    addDate: '日期',
    addStoryTitle: '标题',
    addStory: '这段回忆…',
    addSubmit: '挂上圣诞树',
    addDefaultTitle: '新的一段回忆',
    addDefaultStory: '这是属于我们的另一段回忆。',
    addSuccess: '已经挂上圣诞树啦',
    addFailed: '保存失败：浏览器存储空间不足，请换一张小一点的照片',
    quota: '最多可以添加 24 张自定义照片',
    panelTitle: '回忆收藏',
    panelClose: '关闭',
    resetProgress: '重置回忆进度',
    resetConfirm: '再点一次，确认重置',
    replayIntro: '重新打开这份礼物',
    blizzard: '摇一摇 · 下一场暴雪',
    panelNote: '所有回忆只保存在你自己的浏览器里。',
  },

  // ───────────── 树下四份礼物 ─────────────
  gifts: {
    labels: ['一封写给你的信', '我们的回忆', '许愿星', '神秘礼物'],
    labelsUnlocked: ['一封写给你的信', '我们的回忆', '许愿星', '送给最重要的人'],
    letterHint: '轻触信封，展开这封信',
    autoplayStart: '让回忆慢慢播放',
    lockedMessage: '还有回忆没有被找到，最后一份礼物还在等你。',
    unlockedMessage: '最后一份礼物，为你解锁。',
    allFoundMessage: '所有回忆都被点亮了，最后一份礼物正在醒来…',
    wishLabel: '许愿星',
    mysteryLabel: '神秘礼物',
  },

  // ───────────── 第三份礼物：许愿星 ─────────────
  wish: {
    title: '许愿星',
    prompt: '今年圣诞节，有什么愿望想告诉星星吗？',
    placeholder: '写下你的愿望…',
    submit: '把愿望告诉星星',
    skip: '再想想',
    sending: '正在把愿望寄给星星…',
    thanks: '愿望已经被星星收好了。',
    thanksSub: '它会一直在夜空里，为你亮着。',
    close: '抬头看看星星',
    emptyToast: '先写下你的愿望吧',
    savedToast: '愿望已保存在这片星空里',
    promptLabel: '写给星星',
  },

  // ───────────── 最终隐藏结局 ─────────────
  finale: {
    enabled: true,
    act1Lines: ['还有最后一盏灯', '我想，留给你亲手点亮。'],
    starHint: '轻触树顶的星星',
    act2StarBurst: '就是现在。',
    poem: [
      '其实',
      '我准备了这么久',
      '只是想把这一年的美好',
      '都送给你',
      '谢谢你，又点亮了我的一年。',
    ],
    greetingEn: 'Merry Christmas',
    closing: '{recipient}，圣诞快乐。',
    signoff: '—— {sender}',
    replay: '再看一次',
    savePoster: '保存这份回忆',
    posterSaved: '纪念海报已经送到你的下载里了',
    posterFailed: '保存失败，请长按图片保存',
    posterLoading: '正在为你制作纪念海报…',
  },

  // ───────────── 相册自动播放 / 回忆入口 ─────────────
  autoplayGiftHint: '正在为你播放这一年的回忆…',

  // ───────────── 主题 ─────────────
  defaultTheme: 'gold',

  // ───────────── 音乐 ─────────────
  music: {
    // 留空 → 使用内置八音盒旋律。想换成自己的歌，把 mp3 放到 public/music/ 再填路径。
    src: '',
    volume: 0.62,
    synth: true,
    // 内置旋律的速度倍率（0.8 更慢更温柔，1.2 更明快）
    tempo: 1,
    fadeIn: 3.2,
  },

  // ───────────── 性能与动画 ─────────────
  quality: 'auto', // 'auto' | 'high' | 'medium' | 'low'
  particleDensity: 1, // 0.5 ~ 1.5 倍整体粒子密度
  animationSpeed: 1, // 整体动画速度倍率
  enableShake: true, // 是否允许摇一摇触发暴雪（iOS 会请求动作权限）

  // ───────────── 其它 ─────────────
  storagePrefix: 'xmas-gift-tree-v1',
  poster: {
    dateLabel: '{year} · Christmas',
    footer: '把这一年的回忆，挂在圣诞树上。',
  },
};

export default config;

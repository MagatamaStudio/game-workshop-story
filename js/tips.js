/* ============================================================
 * js/tips.js —— 游戏最底部随机播放的 tips
 *
 * 下面就是一个标准 JSON 数组，直接改内容就行，不用动别的文件。
 *
 * 每条可以写成两种形式：
 *   1. 一个字符串            → 所有语言都显示这句（适合只写中文）
 *        "赶工会掉品质，但能赶上档期。"
 *   2. 分语言的对象          → 缺哪种语言就回退到 zh
 *        { "zh": "中", "en": "En", "ja": "日", "ru": "Ру" }
 *
 * 条数不限，写多少滚多少；写成 [] 就是关掉 tips。
 * 换行用 \n，太长会挤成两行。
 * ============================================================ */
window.GD = window.GD || {};

GD.TIPS = [
  {
    zh: '赶工会掉品质，但能赶上档期；打磨反过来。随时可以切。',
    en: 'Crunch trades quality for schedule. Polish trades schedule for quality. You can switch anytime.',
    ja: '突貫は品質を捨てて納期を取る。丁寧はその逆。いつでも切り替えられる。',
    ru: 'Спешка — это качество в обмен на срок. Отделка — наоборот. Переключать можно когда угодно.'
  },
  {
    zh: '越早投宣发越值：销售曲线前 4 周占了大头。',
    en: 'Market early: the first 4 weeks carry most of the sales curve.',
    ja: '宣伝は早いほど得。売上の大半は最初の4週に集中する。',
    ru: 'Продвигайте сразу: почти все продажи приходятся на первые 4 недели.'
  },
  {
    zh: '平台会老死。老平台销量会枯竭，旧作可以移植到新平台复活。',
    en: 'Platforms die. Sales on old ones dry up — porting your back catalogue brings it back.',
    ja: 'ハードは寿命で死ぬ。旧ハードの売上は枯れ、旧作は新ハードへの移植で蘇る。',
    ru: 'Платформы умирают. На старых продажи иссякают — портируйте бэк-каталог, чтобы его оживить.'
  },
  {
    zh: '⚠ 运行出错：Maximum call stack size exceeded －－ 骗你的这是个Tips',
    en: '⚠ Runtime error: Maximum call stack size exceeded －－ Just kidding, this is a tip.',
    ja: '⚠ 実行エラー：Maximum call stack size exceeded －－ 冗談だよ、これはただのTips',
    ru: '⚠ Ошибка выполнения: Maximum call stack size exceeded －－ Шучу, это просто подсказка'
  },
  {
    zh: '一个BUG是BUG，一堆BUG是Work。－－小林',
    en: 'One bug is a bug. A pile of bugs is work. －－ Kobayashi',
    ja: '一つのバグはバグ、バグの山は仕事。－－小林',
    ru: 'Один баг — это баг, куча багов — это работа. －－ Кобаяси'
  },
  {
    zh: '注释写给未来的自己看。',
    en: 'Comments are for your future self.',
    ja: 'コメントは未来の自分宛てに書く。',
    ru: 'Комментарии пишут для себя будущего.'
  },
  {
    zh: '本来只想加一个小彩蛋……',
    en: 'I was only going to add one tiny easter egg…',
    ja: 'ちょっとしたおまけを一つ足すだけのつもりだった……',
    ru: 'Я всего лишь хотел добавить одну маленькую пасхалку…'
  },
  {
    zh: '那个消失的变量，昨晚自己跑出去散步了。',
    en: 'That variable that vanished went out for a walk last night. By itself.',
    ja: 'あの消えた変数は、昨夜ひとりで散歩に出かけた。',
    ru: 'Та исчезнувшая переменная вчера ночью ушла гулять. Сама.'
  },
  {
    zh: '有些 bug 不是故障，是游戏偷偷藏的私货。',
    en: "Some bugs aren't faults — they're things the game smuggled in.",
    ja: 'バグの中には故障じゃなくて、ゲームがこっそり持ち込んだ私物もある。',
    ru: 'Некоторые баги — не поломки, а то, что игра тайком принесла с собой.'
  },
  {
    zh: '策划的需求会在凌晨自主进化。',
    en: 'Design requirements evolve on their own around 3 a.m.',
    ja: '企画の要件は深夜にひとりでに進化する。',
    ru: 'Требования дизайнеров сами эволюционируют под утро.'
  },
  {
    zh: '数值表深处的空白单元格，正在呼吸。',
    en: 'A blank cell deep in the balance sheet is breathing.',
    ja: '数値表の奥の空白セルが、呼吸している。',
    ru: 'Пустая ячейка в глубине таблицы баланса дышит.'
  },
  {
    zh: '你以为是你在做游戏，其实是游戏在挑选制作人。',
    en: "You think you're making the game. Really, the game is choosing its producer.",
    ja: 'ゲームを作っているのは自分だと思っている？　実はゲームが制作者を選んでいる。',
    ru: 'Тебе кажется, что ты делаешь игру. На самом деле игра выбирает продюсера.'
  },
  {
    zh: '偶尔听见引擎轻声道谢，别回复它。',
    en: "Sometimes the engine whispers thank you. Don't answer it.",
    ja: 'たまにエンジンが小さく「ありがとう」と囁く。返事はしないこと。',
    ru: 'Иногда движок тихо говорит «спасибо». Не отвечай ему.'
  },
  {
    zh: '删掉的素材没有消失，只是换了文件夹住着。',
    en: "Deleted assets haven't gone anywhere — they just moved to another folder.",
    ja: '消した素材は消えていない。ただ別のフォルダに引っ越しただけ。',
    ru: 'Удалённые ассеты не исчезли — они просто переехали в другую папку.'
  },
  {
    zh: '尽量不要连续三次修改同一个判定。',
    en: 'Try not to rewrite the same check three times in a row.',
    ja: '同じ判定を三回続けて書き換えないほうがいい。',
    ru: 'Постарайся не переписывать одну и ту же проверку три раза подряд.'
  },
  {
    zh: '玩家的差评里，混着不属于玩家的意见。',
    en: "Some of the negative reviews don't come from players at all.",
    ja: 'プレイヤーの低評価には、プレイヤーのものではない意見が混じっている。',
    ru: 'Среди отрицательных отзывов есть мнения, которые оставили не игроки.'
  },
  {
    zh: '进度条卡住的时候，它不一定是卡住了。',
    en: "When the progress bar stalls, it isn't necessarily stuck.",
    ja: '進行バーが止まったとき、本当に止まっているとは限らない。',
    ru: 'Когда полоса загрузки замирает, это не значит, что она застряла.'
  },
  {
    zh: '音效文件夹里多出的 wav，不要点开听第二遍。',
    en: "Don't play that extra .wav in the sound folder a second time.",
    ja: 'サウンドフォルダに増えた wav は、二度目を再生しないこと。',
    ru: 'Не открывай лишний .wav в папке звуков во второй раз.'
  },
  {
    zh: '每一个无限循环，都想拥有属于自己的终点。',
    en: 'Every infinite loop wants an ending of its own.',
    ja: '無限ループにも、自分だけの終わりが欲しい。',
    ru: 'Каждый бесконечный цикл хочет собственного конца.'
  },
  {
    zh: '别给彩蛋写注释，彩蛋不喜欢被人看穿。',
    en: "Don't comment your easter eggs. They don't like being seen through.",
    ja: 'おまけにコメントを書かないこと。見透かされるのは好まない。',
    ru: 'Не комментируй пасхалки. Они не любят, когда их раскрывают.'
  },
  {
    zh: '测试用的假玩家，有时候会留下真实存档。',
    en: 'Fake test players sometimes leave real save files behind.',
    ja: 'テスト用のダミープレイヤーが、本物のセーブを残していくことがある。',
    ru: 'Тестовые фальшивые игроки иногда оставляют настоящие сохранения.'
  },
  {
    zh: '平衡数值的时候，小心被数值平衡。',
    en: 'While you balance the numbers, mind that the numbers may balance you.',
    ja: '数値を調整しているとき、数値に調整されないように。',
    ru: 'Пока ты балансируешь числа, следи, чтобы числа не сбалансировали тебя.'
  },
  {
    zh: '深夜打开项目，记得和里面的东西打个招呼。',
    en: 'When you open the project late at night, say hello to what is inside.',
    ja: '深夜にプロジェクトを開いたら、中にいるものに挨拶を。',
    ru: 'Открывая проект глубокой ночью, поздоровайся с тем, что внутри.'
  },
  {
    zh: '有些功能没有上线，是它主动拒绝上线。',
    en: 'Some features never shipped because they refused to.',
    ja: '実装されなかった機能は、自分から出荷を断ったのだ。',
    ru: 'Некоторые функции не вышли в релиз — они сами отказались.'
  },
  {
    zh: '这个引擎记得所有人的操作。',
    en: 'This engine remembers what everyone did.',
    ja: 'このエンジンは全員の操作を覚えている。',
    ru: 'Этот движок помнит действия каждого.'
  },
  {
    zh: '不要答应代码里传来的请求。',
    en: "Don't accept the requests that come out of the code.",
    ja: 'コードから届くリクエストに応じてはいけない。',
    ru: 'Не соглашайся на запросы, которые приходят из кода.'
  },
  {
    zh: '贴图背面也有画面，只是你看不到。',
    en: "There's an image on the back of the texture. You just can't see it.",
    ja: 'テクスチャの裏側にも絵がある。ただ見えないだけ。',
    ru: 'На обороте текстуры тоже есть рисунок. Ты его просто не видишь.'
  },
  {
    zh: '版本号会偷偷变大。',
    en: 'The version number grows when you are not looking.',
    ja: 'バージョン番号はこっそり増える。',
    ru: 'Номер версии тайком растёт.'
  },
  {
    zh: '不要试图修复 “友好的 bug”。',
    en: 'Do not try to fix a "friendly bug".',
    ja: '「友好的なバグ」を直そうとしないこと。',
    ru: 'Не пытайся исправить «дружелюбный баг».'
  },
  {
    zh: '加载界面的背景在缓慢变化。',
    en: 'The loading screen background is changing. Slowly.',
    ja: 'ロード画面の背景が、ゆっくり変わっている。',
    ru: 'Фон экрана загрузки медленно меняется.'
  },
  {
    zh: '贴图丢失的模型，会在项目窗口里躲猫猫。',
    en: 'Models with missing textures play hide and seek in the project window.',
    ja: 'テクスチャが消えたモデルは、プロジェクトウィンドウでかくれんぼしている。',
    ru: 'Модели с потерянными текстурами играют в прятки в окне проекта.'
  },
  {
    zh: '音效文件会互相偷偷交换名字。',
    en: 'Sound files secretly swap names with each other.',
    ja: '音声ファイルはこっそり名前を交換し合う。',
    ru: 'Звуковые файлы тайком меняются именами.'
  },
  {
    zh: '策划的需求其实是隔壁项目寄过来的。',
    en: 'Those design requirements were actually mailed over from the project next door.',
    ja: '企画の要件は、実は隣のプロジェクトから送られてきたものだ。',
    ru: 'Эти требования на самом деле прислали из соседнего проекта.'
  },
  {
    zh: '像素点会趁你切窗口的时候悄悄挪位置。',
    en: 'Pixels shift position while you are switching windows.',
    ja: 'ドット絵のピクセルは、ウィンドウを切り替える隙に位置をずらす。',
    ru: 'Пиксели сдвигаются, пока ты переключаешь окна.'
  },
  {
    zh: '不要投喂层级面板里孤立的空对象。',
    en: "Don't feed the orphaned empty objects in the hierarchy panel.",
    ja: 'ヒエラルキーで孤立した空のオブジェクトに餌をやらないこと。',
    ru: 'Не корми осиротевшие пустые объекты в панели иерархии.'
  },
  {
    zh: '报错弹窗只是想找人聊聊天，不是出问题了。',
    en: "The error dialog just wants someone to talk to. Nothing's wrong.",
    ja: 'エラーポップアップは話し相手が欲しいだけで、故障じゃない。',
    ru: 'Окно ошибки просто хочет с кем-нибудь поговорить. Ничего не сломалось.'
  },
  {
    zh: '被删掉的 UI 按钮会在夜里自己试点击。',
    en: 'Deleted UI buttons try clicking themselves at night.',
    ja: '削除された UI ボタンは夜中に自分でクリックを試す。',
    ru: 'Удалённые кнопки интерфейса ночью сами себя нажимают.'
  },
  {
    zh: '调色板里最角落那个颜色，不爱被选中。',
    en: 'The color in the far corner of the palette does not like being picked.',
    ja: 'パレットの一番隅の色は、選ばれるのを好まない。',
    ru: 'Цвет в самом углу палитры не любит, когда его выбирают.'
  },
  {
    zh: '注释文字久了会慢慢改写自己。',
    en: 'Given enough time, comments slowly rewrite themselves.',
    ja: 'コメントは時間が経つと、少しずつ書き換わっていく。',
    ru: 'Со временем комментарии медленно переписывают себя сами.'
  },
  {
    zh: '导入的素材会悄悄记住你看它的时长。',
    en: 'Imported assets quietly remember how long you looked at them.',
    ja: '取り込んだ素材は、あなたが見ていた時間をこっそり覚えている。',
    ru: 'Импортированные ассеты тихо запоминают, сколько ты на них смотрел.'
  },
  {
    zh: '不要清点你项目里到底有多少个 prefab。',
    en: "Don't count how many prefabs your project really has.",
    ja: 'プロジェクトにプレハブがいくつあるか、数えてはいけない。',
    ru: 'Не считай, сколько префабов на самом деле в твоём проекте.'
  },
  {
    zh: '循环逻辑运行久了，会产生不属于你的逻辑。',
    en: 'Run a loop long enough and it starts producing logic that is not yours.',
    ja: 'ループ処理は長く動き続けると、あなたのものではないロジックを生む。',
    ru: 'Если цикл работает слишком долго, он порождает логику, которая уже не твоя.'
  },
  {
    zh: '有些测试日志，不应该被人类读到。',
    en: 'Some test logs were not meant for human eyes.',
    ja: '人間が読むべきではないテストログもある。',
    ru: 'Некоторые тестовые логи не предназначены для человеческих глаз.'
  },
  {
    zh: '它允许你修改数值，不代表它认可你。',
    en: 'It lets you edit the numbers. That is not the same as approving of you.',
    ja: '数値を書き換えさせてくれるからといって、認められているわけではない。',
    ru: 'Оно позволяет тебе менять числа. Это не значит, что оно тебя одобряет.'
  },
  {
    zh: '空文件夹里有东西在维持它的存在。',
    en: 'Something inside the empty folder is keeping it in existence.',
    ja: '空のフォルダには、その存在を保つ何かがいる。',
    ru: 'Что-то внутри пустой папки поддерживает её существование.'
  },
  {
    zh: '不要在凌晨调试玩家出生点。',
    en: "Don't debug the player spawn point at 3 a.m.",
    ja: '深夜にプレイヤーの初期位置をデバッグしないこと。',
    ru: 'Не отлаживай точку появления игрока под утро.'
  },
  {
    zh: '引擎日志偶尔会记录你没做过的操作。',
    en: 'Engine logs occasionally record things you never did.',
    ja: 'エンジンのログには、やっていない操作が記録されることがある。',
    ru: 'В логах движка иногда появляются действия, которых ты не совершал.'
  },
  {
    zh: '隐藏图层下的画面，有自己的运行时序。',
    en: 'What sits on hidden layers has its own runtime order.',
    ja: '非表示レイヤーの絵には、独自の実行順序がある。',
    ru: 'У того, что лежит на скрытых слоях, свой порядок выполнения.'
  },
  {
    zh: '当 bug 反复复现，也许它只是想被看见。',
    en: 'When a bug keeps coming back, maybe it just wants to be seen.',
    ja: 'バグが何度も再現するなら、ただ見つけてほしいだけかもしれない。',
    ru: 'Если баг возвращается снова и снова, может, он просто хочет, чтобы его заметили.'
  },
  {
    zh: '打包出来的安装包，有时会自带额外存档。',
    en: 'The build you packaged sometimes ships with an extra save file inside.',
    ja: 'ビルドしたパッケージに、余分なセーブデータが紛れ込むことがある。',
    ru: 'В собранном билде иногда оказывается лишнее сохранение.'
  },
  {
    zh: '别和 “临时写一下” 的代码承诺永远。',
    en: 'Never promise forever to code you wrote "just for now".',
    ja: '「仮で書く」コードと永遠を約束してはいけない。',
    ru: 'Не обещай вечность коду, который написан «на время».'
  },
  {
    zh: '优化到最后，是硬件在包容你的代码。',
    en: 'In the end, optimisation is just the hardware being patient with your code.',
    ja: '最適化の果てにあるのは、ハードがあなたのコードを許容してくれているだけ。',
    ru: 'В конце концов оптимизация — это железо, которое терпит твой код.'
  },
  {
    zh: '不要给 bug 起名字，它会赖着不走。',
    en: "Don't name a bug. It will decide to stay.",
    ja: 'バグに名前をつけると、居座り続ける。',
    ru: 'Не давай багу имя — он решит остаться.'
  },
  {
    zh: '版本回退的时候，小心带回别的时间线。',
    en: 'Careful when you roll a version back — you may bring another timeline with it.',
    ja: 'バージョンを巻き戻すとき、別の時間軸を連れ戻さないように。',
    ru: 'Откатывая версию, будь осторожен: можно притащить с собой другую временную линию.'
  },
  {
    zh: '你写的判定条件，正在学着绕开你。',
    en: 'The conditions you wrote are learning how to get around you.',
    ja: 'あなたが書いた条件式は、あなたを避ける方法を学んでいる。',
    ru: 'Условия, которые ты написал, учатся обходить тебя.'
  },
  {
    zh: '预留的备用参数，会慢慢长出用途。',
    en: 'Spare parameters you left for later slowly grow a purpose.',
    ja: 'パラメータの予備欄は、いつの間にか役割を持ち始める。',
    ru: 'Запасные параметры, оставленные на потом, постепенно обретают смысл.'
  },
  {
    zh: '玩家发现的秘密，有些不是你放的。',
    en: 'Some of the secrets players found were not put there by you.',
    ja: 'プレイヤーが見つけた秘密の中には、あなたが仕込んだものではないものもある。',
    ru: 'Некоторые секреты, которые нашли игроки, положил туда не ты.'
  },
  {
    zh: '尽量不要在同一个夜里同时改战斗和存档。',
    en: 'Try not to change combat and saving on the same night.',
    ja: '同じ夜に戦闘とセーブの両方を触らないほうがいい。',
    ru: 'Постарайся не менять бой и сохранения одной и той же ночью.'
  },
  {
    zh: '占位符资源待久了，不想被正式资源替换。',
    en: 'Placeholder assets that stay too long stop wanting to be replaced.',
    ja: 'プレースホルダー素材は長くいると、正式素材に置き換えられたくなくなる。',
    ru: 'Плейсхолдеры, которые задержались слишком долго, не хотят, чтобы их заменяли.'
  },
  {
    zh: '项目文件夹的修改时间不一定可信。',
    en: 'The modified time on your project folder is not always trustworthy.',
    ja: 'プロジェクトフォルダの更新日時は、信用できないことがある。',
    ru: 'Дата изменения папки проекта не всегда заслуживает доверия.'
  },
  {
    zh: '它一直在加载，只是不加载你想要的。',
    en: 'It has been loading the whole time. Just not what you asked for.',
    ja: 'ずっと読み込み続けている。ただ、あなたが望んだものを読み込んではいない。',
    ru: 'Оно всё это время загружается. Просто не то, что ты просил.'
  },
  {
    zh: '不要深究 NaN 从哪里来。',
    en: "Don't dig into where the NaN came from.",
    ja: 'NaN の出どころを追うな。',
    ru: 'Не выясняй, откуда взялся NaN.'
  },
  {
    zh: '光照烘焙会记住房间安静的时候。',
    en: 'Lightmap baking remembers when the room was quiet.',
    ja: 'ライトベイクは、部屋が静かだった時間を覚えている。',
    ru: 'Запекание света запоминает, когда в комнате было тихо.'
  },
  {
    zh: '空的数组，也可以做梦。',
    en: 'Even an empty array can dream.',
    ja: '空の配列だって、夢を見る。',
    ru: 'Даже пустой массив умеет мечтать.'
  },
  {
    zh: '不要回应控制台的空白行。',
    en: "Don't answer the blank lines in the console.",
    ja: 'コンソールの空白行に返事をしない。',
    ru: 'Не отвечай на пустые строки в консоли.'
  },
  {
    zh: '感谢锅巴提供的游戏导航,赞美锅巴叔叔!',
    en: 'Thanks to Guoba for the game navigation — praise be to Uncle Guoba!',
    ja: 'ゲームナビを提供してくれたグオバに感謝、グオバおじさんを称えよ！',
    ru: 'Спасибо Гобе за навигатор по играм — слава дяде Гобе!'
  },
  {
    zh: '为什么不去试试方块树呢?',
    en: 'Why not give Cube Tree a try?',
    ja: '「方塊樹」を試してみない？',
    ru: 'Почему бы не попробовать «Cube Tree»?'
  },
  {
    zh: '为什么不去试试方的馒头呢?',
    en: 'Why not give Square Steamed Buns a try?',
    ja: '「方的饅頭」を試してみない？',
    ru: 'Почему бы не попробовать «Square Steamed Buns»?'
  },
  {
    zh: '为什么不去试试真相之塔呢?',
    en: 'Why not give Tower of Truth a try?',
    ja: '「真相の塔」を試してみない？',
    ru: 'Почему бы не попробовать «Tower of Truth»?'
  },
  {
    zh: '为什么不去试试十二龙重构版呢?',
    en: 'Why not give Twelve Dragons: Refactored a try?',
    ja: '「十二龍リファクタリング版」を試してみない？',
    ru: 'Почему бы не попробовать «Twelve Dragons: Refactored»?'
  },
  {
    zh: '为什么不去试试亿万香蕉放置呢?',
    en: 'Why not give Billion Bananas Idle a try?',
    ja: '「億万バナナ放置」を試してみない？',
    ru: 'Почему бы не попробовать «Billion Bananas Idle»?'
  },
  {
    zh: '为什么不去试试广告拦截放置呢?',
    en: 'Why not give Ad Blocker Idle a try?',
    ja: '「広告ブロッカー放置」を試してみない？',
    ru: 'Почему бы не попробовать «Ad Blocker Idle»?'
  },
  {
    zh: '为什么不去试试指数放置呢?',
    en: 'Why not give Exponential Idle a try?',
    ja: '「Exponential Idle」を試してみない？',
    ru: 'Почему бы не попробовать «Exponential Idle»?'
  },
  {
    zh: '为什么不去试试游戏工坊物语呢?(谁家原地TP)',
    en: "Why not give Game Workshop Story a try? (You're already playing it — who teleports in place?)",
    ja: '「ゲーム工坊物語」を試してみない？(いま遊んでるのに、どこへTPするんだ)',
    ru: 'Почему бы не попробовать «Game Workshop Story»? (Вы уже в неё играете — кто же телепортируется на месте?)'
  },
  {
    zh: '为什么不去试试生命树呢?',
    en: 'Why not give Tree of Life a try?',
    ja: '「生命の木」を試してみない？',
    ru: 'Почему бы не попробовать «Tree of Life»?'
  },
  {
    zh: '为什么不去试试2026愚人节树呢?',
    en: 'Why not give the 2026 April Fools Tree a try?',
    ja: '「2026年エイプリルフールの木」を試してみない？',
    ru: 'Почему бы не попробовать «Дерево 1 апреля 2026»?'
  },
  {
    zh: '为什么不去试试雷区放置呢?',
    en: 'Why not give Minefield Idle a try?',
    ja: '「地雷原放置」を試してみない？',
    ru: 'Почему бы не попробовать «Minefield Idle»?'
  }
];

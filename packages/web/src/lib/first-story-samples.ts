export type StorytellerRelationId = 'mom' | 'dad' | 'grandmother' | 'grandfather' | 'self'

export interface StorytellerRelationOption {
  id: StorytellerRelationId
  label: { en: string; 'zh-CN': string }
  prompts: { en: string[]; 'zh-CN': string[] }
}

export interface FirstStorySample {
  id: string
  relation: StorytellerRelationId
  label: { en: string; 'zh-CN': string }
  prompt: { en: string; 'zh-CN': string }
  transcript: { en: string; 'zh-CN': string }
  fallback: {
    en: FirstStoryResultPayload
    'zh-CN': FirstStoryResultPayload
  }
}

export interface FirstStoryResultPayload {
  title: string
  summary: string
  comfortNote: string
  followUpQuestions: string[]
}

export const STORYTELLER_RELATIONS: StorytellerRelationOption[] = [
  {
    id: 'mom',
    label: { en: 'Mom', 'zh-CN': '妈妈' },
    prompts: {
      en: [
        'What is one meal from your childhood home that you can still smell right away?',
        'What was your favorite thing to do after school when you were ten?',
        'Who taught you a small everyday habit that you still keep today?',
      ],
      'zh-CN': [
        '小时候家里有哪一道菜，现在一想到还能闻到它的香味？',
        '你十岁左右放学以后，最喜欢干的一件小事是什么？',
        '有没有一个生活小习惯，是哪位长辈教给你、你一直保留到现在的？',
      ],
    },
  },
  {
    id: 'dad',
    label: { en: 'Dad', 'zh-CN': '爸爸' },
    prompts: {
      en: [
        'What was your very first job, and what do you remember about your first paycheck?',
        'What bike, tool, or object did you take the best care of when you were young?',
        'Tell me about a trip or rainy day that did not go as planned, but makes you laugh now.',
      ],
      'zh-CN': [
        '你的第一份工作是什么？还记得拿到第一笔工资那天是怎么花的吗？',
        '你年轻时候最宝贝的一件东西（比如自行车、收音机或工具）是什么？',
        '讲一件当年出了点小意外、但现在想起来会忍不住笑的事情吧。',
      ],
    },
  },
  {
    id: 'grandmother',
    label: { en: 'Grandmother', 'zh-CN': '奶奶 / 外婆' },
    prompts: {
      en: [
        'What did the street or village where you grew up look like in the morning?',
        'What song, lullaby, or saying do you remember hearing around the house?',
        'What holiday dish or preparation always meant the whole family was coming home?',
      ],
      'zh-CN': [
        '你小时候住的那条街或者村子，早上起来是什么样子的？',
        '家里以前有没有常哼的小调，或者长辈常挂在嘴边的一句话？',
        '过年过节只要开始准备哪样东西，你就知道全家人都要回来了？',
      ],
    },
  },
  {
    id: 'grandfather',
    label: { en: 'Grandfather', 'zh-CN': '爷爷 / 外公' },
    prompts: {
      en: [
        'Where did you used to sit when you wanted to rest after a long day?',
        'What skill did you learn by watching older neighbors or relatives work?',
        'What is one change in your hometown that still surprises you when you think about it?',
      ],
      'zh-CN': [
        '以前忙完一天，你最喜欢坐在什么地方歇一会儿？',
        '你年轻时有什么手艺，是跟着邻里或长辈一点点看会的？',
        '这些年老家变化很大，哪一处变化最让你觉得不可思议？',
      ],
    },
  },
  {
    id: 'self',
    label: { en: 'Myself', 'zh-CN': '我自己（先试录）' },
    prompts: {
      en: [
        'Describe one ordinary evening from childhood that you would love to revisit for five minutes.',
        'What is one small memory of your parents that always makes you smile?',
        'When did you first realize you were picking up one of your parents’ phrases?',
      ],
      'zh-CN': [
        '如果能回到童年里一个很普通的傍晚，你最想再待五分钟的是哪一次？',
        '想到父母的时候，最先跳出来的那个温暖小画面是什么？',
        '你是什么时候突然发现，自己说话的语气越来越像爸爸或妈妈的？',
      ],
    },
  },
]

export const FIRST_STORY_SAMPLES: FirstStorySample[] = [
  {
    id: 'rainy-bicycle-lunch',
    relation: 'mom',
    label: { en: 'Sample: The warm lunchbox on a rainy day', 'zh-CN': '示例：雨天送来的热饭盒' },
    prompt: {
      en: 'What is one meal from your childhood home that you can still smell right away?',
      'zh-CN': '小时候家里有哪一道菜，现在一想到还能闻到它的香味？',
    },
    transcript: {
      en: 'Whenever it poured during primary school, my mom wrapped an aluminum lunchbox inside an old cotton towel so the steamed egg and scallions would stay warm on her bicycle rack. By the time she handed it through the school gate, the towel was soaked, her bangs were dripping, and the egg inside was still steaming hot. Even today, the smell of toasted sesame oil in a warm bowl instantly takes me back to that gate.',
      'zh-CN': '上小学那会儿只要一下大雨，我妈就会把铝饭盒裹在一条旧棉毛巾里，绑在二八大杠的后座上。里面装的往往是刚蒸好的葱花蛋羹，滴了两滴香油。等她推着车送到校门口递给我的时候，毛巾全湿透了，刘海一缕一缕贴在额头上，可打开饭盒那一刻里面还在冒热气。直到现在，只要闻到热腾腾的香油和葱花味，我一下就会想起那个校门口。',
    },
    fallback: {
      en: {
        title: 'The Warm Lunchbox Through the Rain',
        summary: 'On rainy primary school days, Mom wrapped an aluminum lunchbox of steamed egg and scallions inside a cotton towel and biked it to the school gate. Even soaked from the rain, the food arrived steaming—and the scent of sesame oil still brings that gate right back.',
        comfortNote: 'The quiet contrast between the soaked towel and the steaming egg shows how steadily everyday care was built into ordinary mornings.',
        followUpQuestions: [
          'What did the school gate look like when you stood waiting for her?',
          'Did she ever stay to eat with you, or hurry straight back to work?',
          'Have you ever recreated that steamed egg for someone in your family?',
        ],
      },
      'zh-CN': {
        title: '雨天校门口的热饭盒',
        summary: '小学每逢大雨，妈妈总把装着葱花蛋羹的铝饭盒裹进旧棉毛巾，骑车送到校门口。哪怕自己淋湿了，饭盒打开时依然冒着热气；这份香油与葱花的味道至今还能瞬间唤起当时的画面。',
        comfortNote: '湿透的毛巾与冒着热气的蛋羹形成鲜明对比，把平淡日子里的稳稳牵挂留在了记忆里。',
        followUpQuestions: [
          '那时候你站在校门口等她，周边还有哪些熟悉的小摊或建筑？',
          '妈妈递完饭盒后会陪你站一会儿，还是马上赶回去忙？',
          '后来你自己做饭时，有没有试着复刻过那碗葱花蛋羹？',
        ],
      },
    },
  },
  {
    id: 'first-paycheck-radio',
    relation: 'dad',
    label: { en: 'Sample: Dad’s first paycheck and pocket radio', 'zh-CN': '示例：第一笔工资和小收音机' },
    prompt: {
      en: 'What was your very first job, and what do you remember about your first paycheck?',
      'zh-CN': '你的第一份工作是什么？还记得拿到第一笔工资那天是怎么花的吗？',
    },
    transcript: {
      en: 'My first paycheck came from sorting parts at a small hardware shop after school. Before spending anything on myself, I walked straight to the corner stall to buy two warm sweet pastries for my parents. With the few bills left over, I picked up a secondhand pocket radio that only caught two clear stations at night. I used to fall asleep listening to baseball scores and soft weather reports with the speaker tucked beside my pillow.',
      'zh-CN': '我的第一份零钱是在街口五金店放学后帮忙分类螺丝赚来的。发钱那天我一分没给自己留，先去转角摊子买了两块刚出炉的桂花糕带给爸妈。剩下的几张小票子，刚好换了一台二手的袖珍收音机，晚上能清楚收到两个台。那时候睡觉我就把小喇叭放在枕头边，听着夜间新闻和天气预报慢慢睡着。',
    },
    fallback: {
      en: {
        title: 'Warm Pastries and a Pocket Radio',
        summary: 'After earning his very first paycheck sorting parts at a hardware shop, he first bought two warm pastries for his parents before spending the rest on a secondhand pocket radio. Listening to night broadcasts beside his pillow turned those two clear stations into a nightly comfort.',
        comfortNote: 'Sharing the first bit of earnings at home before buying one small treasure captures both pride and generosity.',
        followUpQuestions: [
          'How did your parents react when you handed them the pastries?',
          'Do you remember the name or voice of the late-night radio host?',
          'What happened to that pocket radio over the years?',
        ],
      },
      'zh-CN': {
        title: '桂花糕与枕边小收音机',
        summary: '在五金店分类螺丝挣到第一笔钱后，他先去转角买了两块刚出炉的桂花糕带给父母，剩下的零钱换了一台只能收到两个台的二手袖珍收音机。从此睡前把小喇叭放在枕边听广播，成了那段岁月最安心的习惯。',
        comfortNote: '把第一笔收入先分享给家人，再给自己留下一件小小陪伴物，这份踏实与体贴非常动人。',
        followUpQuestions: [
          '爸妈收到那两块桂花糕的时候，脸上是什么表情？说了什么？',
          '还记得晚上那两个电台经常放的节目或者播音员的声音吗？',
          '那台二手小收音机后来陪了你多久？',
        ],
      },
    },
  },
]

export function isChineseLocale(locale?: string): boolean {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('zh')
}

export function getRelationPrompts(relationId: StorytellerRelationId, locale?: string): string[] {
  const relation = STORYTELLER_RELATIONS.find((item) => item.id === relationId) ?? STORYTELLER_RELATIONS[0]
  return isChineseLocale(locale) ? relation.prompts['zh-CN'] : relation.prompts.en
}

export function getSampleById(sampleId?: string): FirstStorySample {
  return FIRST_STORY_SAMPLES.find((sample) => sample.id === sampleId) ?? FIRST_STORY_SAMPLES[0]
}

export function buildFallbackStoryResult({
  transcript,
  locale,
  relation,
}: {
  transcript: string
  locale?: string
  relation?: StorytellerRelationId
}): FirstStoryResultPayload {
  const zh = isChineseLocale(locale)
  const clean = transcript.replace(/\s+/g, ' ').trim()
  const snippet = clean.length > 120 ? `${clean.slice(0, 120)}...` : clean
  const shortTitleSource = clean.split(/[。！？.!?\n]/)[0]?.trim() || clean
  const maxTitleLen = zh ? 20 : 48
  const title = shortTitleSource.length > maxTitleLen
    ? `${shortTitleSource.slice(0, maxTitleLen - 3)}...`
    : shortTitleSource

  const relationLabel = STORYTELLER_RELATIONS.find((item) => item.id === relation)?.label[zh ? 'zh-CN' : 'en']
    ?? (zh ? '家人' : 'family member')

  return {
    title: title || (zh ? '一段珍贵的家庭回忆' : 'A Family Memory Worth Keeping'),
    summary: zh
      ? `这是关于${relationLabel}的一段口述记忆：「${snippet}」`
      : `A spoken memory from ${relationLabel}: "${snippet}"`,
    comfortNote: zh
      ? '每一个被认真听见的生活细节，都是留给家人最真实的声音档案。'
      : 'Every ordinary detail spoken out loud becomes a real piece of family history worth keeping.',
    followUpQuestions: zh
      ? [
          '当时发生这件事的时候，你大概多大？身边还有谁在？',
          '这件事里哪一个小画面或者声音，你到现在还记得最清楚？',
          '如果今天再遇到同样的情景，你会怎么跟下一辈讲起它？',
        ]
      : [
          'About how old were you when this happened, and who else was there?',
          'Which small visual detail, sound, or smell stands out most vividly today?',
          'What would you want younger family members to remember about this moment?',
        ],
  }
}

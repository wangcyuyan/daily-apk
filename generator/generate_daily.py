#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
每日内容生成器 v3 —— B 模式：实时生成 + 真实文库轮换
=================================================================
两条固定栏目，每天各不相同、可长期不重复：
    · psychology：每天一条心理学/哲学概念 + 大白话（LLM 实时写；失败回退精选库）
    · mao：每天一段《毛泽东选集》真实原文 + 大白话（真实文库按天轮换；LLM 只写大白话）

【B 模式铁律：毛选原文绝不编造】
    · 毛选源文只来自：内置真实段落库（已核实出处）或 marxists.org 真实文库。
    · LLM 的权限仅限于"写大白话解释"，绝不允许它生成/改写毛选原文。
    · 任何抓取或 LLM 失败，都回退到内置真实段落库——保证准确、不空屏、不编造。

【运行环境】
    · 本脚本在有网 + 有 LLM 密钥处运行才进入"完全实时"；沙箱无网无密钥时自动降级，
      仍产出准确的真实内容（只是当天不是实时抓的）。
    · LLM 用 OpenAI 兼容接口，读环境变量：LLM_BASE_URL / LLM_API_KEY / LLM_MODEL。
    · 在 WorkBuddy 自动化里跑时，可把密钥注入环境变量，或让自动化本身产内容后写 data.json。
"""

import argparse
import json
import os
import sys
import datetime
import hashlib
import urllib.request
import urllib.error
import re

try:
    from validate_data import SCHEMA_VERSION, validate_entry, validate_archive
except ImportError:  # 作为包导入时
    from .validate_data import SCHEMA_VERSION, validate_entry, validate_archive

# ---------- 配置 ----------
HERE = os.path.dirname(os.path.abspath(__file__))


def _load_env_file(path):
    """极简 .env 加载器：仅补充 os.environ 中缺失的变量（不覆盖已存在的）。
    把 LLM 密钥放到脚本同目录的 .env（已 gitignore），本地/自动化都能读到，又不进版本库。"""
    try:
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k, v = k.strip(), v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
    except FileNotFoundError:
        pass


_load_env_file(os.path.join(HERE, ".env"))


# 关键：网页(index.html) fetch 的是同目录的 data.json，即 docs/data.json。
# 生成内容必须落在这里，APK 每天拉取的才是当天最新；否则会一直显示旧数据。
OUTPUT = os.path.join(HERE, "..", "docs", "data.json")
# 往期归档（网页“往期”页签读取；每天 upsert，保留一年）
ARCHIVE = os.path.join(HERE, "..", "docs", "archive.json")
# 近 N 天选题历史（用于去重的本地账本，不进版本库之外的任何地方）
HISTORY = os.path.join(HERE, "history.json")
AVOID_DAYS = 45
TIMEOUT = 8
GENERATOR_VERSION = "3.1.0"
BEIJING_TZ = datetime.timezone(datetime.timedelta(hours=8))
_LOG_TO_STDERR = False


def log(message):
    """--stdout 模式下日志走 stderr，保证 stdout 是纯 JSON。"""
    print(message, file=sys.stderr if _LOG_TO_STDERR else sys.stdout)

# "live" = B 模式（实时生成 + 真实文库轮换）；"curated" = A 模式（仅精选库）
MODE = os.environ.get("GEN_MODE", "live")

LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1")
LLM_API_KEY = os.environ.get("LLM_API_KEY", "")
LLM_MODEL = os.environ.get("LLM_MODEL", "gpt-4o-mini")


# =====================================================================
# 内置真实段落库（B 模式的准确性兜底，也是"真实文库"的离线等价物）
# 每条都是真实毛选/心理哲学原文 + 已核实出处 + 手写大白话。绝不编造。
# =====================================================================

PSYCHOLOGY_POOL = [
    {"title": "心流（Flow）", "content": "人全神贯注做一件事，投入得忘了时间、忘了自我，这种状态叫心流。",
     "plain": "大白话：你有没有过打游戏/画画/写东西，一抬头发现怎么两小时过去了？那就是心流。它发生的秘诀就一个——任务难度刚好卡在你'跳一跳够得着'的位置：太简单无聊，太难焦虑。所以想进入心流，别一上来挑战地狱难度，也别一直重复已经会的。",
     "source": "积极心理学 · 契克森米哈伊"},
    {"title": "损失厌恶（Loss Aversion）", "content": "面对同等数量的得与失，失去带来的痛苦，大约是得到带来快乐的两倍。",
     "plain": "大白话：捡到 100 块的开心，远抵不过丢了 100 块的难受。所以人天生'怕亏'多过'想赚'。商家最懂这招：'限时优惠错过就没了'比'买了能省'更催你下单。知道这点的用处是——做决定时提醒自己：我到底是在亏怕了，还是真的划算？",
     "source": "行为经济学 · 卡尼曼 / 特沃斯基"},
    {"title": "自我实现预言（Self-fulfilling Prophecy）", "content": "你先入为主地认定某结果会发生，你的行为会不自觉地把它变成现实。",
     "plain": "大白话：你觉得'我肯定考不过'，于是不复习、紧张、真考砸了——预言自己实现了。反过来，你觉得'这事我能成'，就会更上心、更努力，结果真成了。同样的道理也伤人也助人，所以别随口给自己贴'我不行'的标签。",
     "source": "社会学 · 默顿"},
    {"title": "邓宁-克鲁格效应（Dunning-Kruger）", "content": "能力越差的人，越容易高估自己；越专业的人，反而越觉得'自己也不过如此'。",
     "plain": "大白话：半桶水晃得最响。刚学两天就觉得自己'懂了'的，往往是最不懂的；真正的大佬反而总说'我还有很多不会'。所以当你特别自信'这还不简单'时，先停一下——你很可能正站在'无知之巅'。",
     "source": "认知心理学 · 邓宁 / 克鲁格"},
    {"title": "认知重构（Cognitive Restructuring）", "content": "情绪不是由事情本身引起，而是由你对事情的想法引起；换个想法，就能换种情绪。",
     "plain": "大白话：老板没回消息，你脑子里跑'他肯定对我不满'→ 焦虑。但如果换成'他可能在开会'→ 平静。事情没变，变的是你编的那个'故事'。下次情绪低落，先抓出脑子里的台词，问一句：这是事实，还是我脑补的？",
     "source": "认知行为疗法（CBT）"},
    {"title": "成长型思维（Growth Mindset）", "content": "相信能力是可以通过练习增长的，而非天生固定。",
     "plain": "大白话：两类人——'我不擅长数学'（固定型）和'我还没学会数学'（成长型）。差一个字，结局天差地别：前者遇挫就认命，后者把失败当'暂时没会'。把'我不行'偷偷换成'我还没行'，你就已经从认输改成继续练了。",
     "source": "教育心理学 · 德韦克"},
    {"title": "斯多葛控制二分法", "content": "把事分成'我能控制的'和'我控制不了的'，只把精力花在前者。",
     "plain": "大白话：下雨堵车、别人怎么看我、过去发生的事——这些你管不了，纠结只会内耗。而你的努力、你的态度、你今天的选择——这些你管得了。斯多葛不是躺平，是聪明地把力气用在'能使上劲'的地方，剩下的随它去。",
     "source": "斯多葛学派 · 爱比克泰德"},
    {"title": "峰终定律（Peak-End Rule）", "content": "人对一段经历的记忆，几乎只由'最强烈的时刻'和'结束时的感受'决定，中间过程常被忽略。",
     "plain": "大白话：一场旅行玩了七天，你记得的往往是'最美那个下午'和'临走那顿饭'，中间的平淡全忘了。所以想给人留好印象：制造一个高光时刻 + 收个漂亮的尾，比全程平庸地'都还行'管用得多。",
     "source": "行为经济学 · 卡尼曼"},
    {"title": "锚定效应（Anchoring）", "content": "人做判断时，会被最先接触到的那个数字'锚住'，后续估计都绕着它转。",
     "plain": "大白话：一件衣服标价 1999 划掉写'现价 599'，你觉得捡便宜了——其实 599 贵不贵，你本来没概念，是那个 1999 把你锚在了'这东西值两千'的错觉上。砍价、谈薪都一样：谁先抛数字，谁就悄悄定了谈判的'锚'。",
     "source": "行为经济学 · 卡尼曼 / 特沃斯基"},
    {"title": "认知失调（Cognitive Dissonance）", "content": "当行为与已有观念冲突时，人会感到不适，于是倾向于改变观念来消除冲突。",
     "plain": "大白话：你明知道抽烟不好还抽，心里别扭，怎么办？大脑帮你改想法：'我叔抽了一辈子也挺好'、'抽根烟放松一下'——不是戒烟，是改嘴硬。人为了不别扭，常常不是改行为，而是改说辞。识破它，才能真的改行为。",
     "source": "社会心理学 · 费斯汀格"},
    {"title": "破窗效应（Broken Windows）", "content": "环境中若出现微小的失序不被纠正，会诱使更多人效仿，失序进一步扩大。",
     "plain": "大白话：一栋楼有扇窗破了没人修，很快别的窗也被砸；地上有第一团纸没人捡，大家就都随手扔。小错不管，就会养出大错。所以不管是管团队还是管自己，别对小毛病说'没事'——第一扇破窗最贵。",
     "source": "犯罪心理学 · 威尔逊 / 凯林"},
    {"title": "情绪粒度（Emotional Granularity）", "content": "能精细区分并命名自己情绪的人，更容易调节情绪、更少被情绪淹没。",
     "plain": "大白话：有人说'我好烦'，有人能分清'我是委屈，不是生气；是焦虑，不是害怕'。后者就像给情绪装了'高清镜头'——分得越细，越知道该怎么治：委屈要被听见，焦虑要拆解任务。只会说'烦'的人，往往卡在情绪里出不来。",
     "source": "情绪心理学 · 巴瑞特"},
    {"title": "自我决定论（Self-Determination）", "content": "人持久地主动做事，靠三样基本需求：自主、胜任、关系。",
     "plain": "大白话：为什么有人不用催也干得欢？因为他'自己选的'（自主）、'确实能干好'（胜任）、'觉得自己被需要'（关系）。这三条缺一条，干劲就掉一块。管人、带娃、激励自己，都得往这三格子上补，光喊'加油'没用。",
     "source": "动机心理学 · 德西 / 瑞安"},
    {"title": "社会认同（Social Proof）", "content": "在不确定的情境下，人倾向于模仿他人的行为来判断什么是正确的。",
     "plain": "大白话：两家店，一家排队一家空，你大概率进排队的——'这么多人选，总没错'。这招被用在销量展示、好评刷屏上。好处是省力，坏处是容易盲从。用它的反面提醒自己：大家都在做的，未必对，可能只是大家都在从众。",
     "source": "社会心理学 · 西奥迪尼"},
    {"title": "沉没成本（Sunk Cost）", "content": "已经付出且无法收回的时间、金钱或精力，会影响人继续投入的决定，哪怕继续下去并不划算。",
     "plain": "大白话：电影看了一半很难看，你舍不得票钱硬撑到散场；项目明知道没戏，却因为'都投这么多了'继续加钱。真正该问的不是'我已经花了多少'，而是'如果现在从头选，我还会选它吗'。过去的付出已经收不回来，别让它们绑架你的下一步。",
     "source": "行为经济学 · 阿克斯 / 布鲁默"},
    {"title": "确认偏误（Confirmation Bias）", "content": "人更愿意寻找、相信那些能印证自己已有看法的信息，而忽略或贬低相反的证据。",
     "plain": "大白话：你一旦认定了某个观点，刷到的每条内容都像在替你作证——算法也乐意喂你想看的。想少被骗一点，就故意去找找反方怎么说，问自己一句：什么样的事实会让我改变主意？如果这句话答不上来，那就不是判断，只是立场。",
     "source": "认知心理学 · 沃森"},
    {"title": "规划谬误（Planning Fallacy）", "content": "人做计划时往往过于乐观，低估任务所需的时间、成本和可能遇到的风险。",
     "plain": "大白话：明明半小时的活，你写计划时觉得十分钟就能搞定，结果拖到一晚上。不是你不努力，是人天生看低估意外。给计划留个'缓冲区'：把估计时间乘上 1.5，再写下最可能出岔子的三个地方，按时完成会比你想的轻松。",
     "source": "心理学 · 卡尼曼 / 特沃斯基"},
    {"title": "皮格马利翁效应（Pygmalion Effect）", "content": "他人的期待会影响一个人的表现：被寄予高期望的人，常常真的表现得更好。",
     "plain": "大白话：老师觉得某个学生'有潜力'，就会多给他机会、多鼓励，学生因此更自信、更用功，最后成绩真的上去了。反过来，被当成'差生'的孩子也容易越掉越低。你对自己和身边人的那句期待，可能正在悄悄塑造结果。",
     "source": "教育心理学 · 罗森塔尔 / 雅各布森"},
    {"title": "旁观者效应（Bystander Effect）", "content": "在场旁观的人越多，每个人出手帮助的可能性反而越低，因为责任感被分散了。",
     "plain": "大白话：街上有人摔倒，一个人会去扶，围了二十个人却个个在等别人先动。不是人心变冷，是大家都在想'总有人会管'。所以真遇到事要喊得具体：'穿蓝衣服的那位，请帮我打一下 120'——把责任落到一个人身上，比喊'谁来帮帮我'管用得多。",
     "source": "社会心理学 · 达利 / 拉塔内"},
    {"title": "从众效应（Conformity）", "content": "为了融入群体或避免显得异类，人会跟随多数人的意见，哪怕自己心里并不认同。",
     "plain": "大白话：会议室里一群人点头说好，你心里觉得不对，嘴上也跟着'嗯，可以'——事后才发现大家都觉得不对。经典的阿希实验早就说明：压力之下，人会怀疑自己的眼睛。下次想说'我和大家不一样'时，停三秒，也许还有别人在等你先说。",
     "source": "社会心理学 · 阿希"},
    {"title": "延迟满足（Delayed Gratification）", "content": "为得到更长远的收益，主动放弃眼前可得的较小满足的能力。",
     "plain": "大白话：现在刷手机很爽，作业留到明早很慌；现在多背二十个词很闷，考试那天很稳。延迟满足不是让你吃苦，而是给重要的事排个队：先把十分钟的小事做完，再奖励自己刷一会儿——你会发现，能等的人通常拿到的更多。",
     "source": "发展心理学 · 米歇尔"},
    {"title": "框架效应（Framing Effect）", "content": "同一件事用不同方式描述，会让人得出完全不同的判断：'成功率九成'听起来比'失败率一成'更让人放心。",
     "plain": "大白话：同一个手术，'活下来的有九成'听起来能干，'死掉的有十分之一'听起来可怕。数字没变，变的是说话的角度。商家、新闻、甚至你自己都在用框架。做决定时把同一件事正着说一遍、反着说一遍，答案往往就藏在这两句之间。",
     "source": "行为经济学 · 卡尼曼 / 特沃斯基"},
]

# 内置真实毛选段落库：全部为真实原文 + 已核实出处 + 手写大白话。
# B 模式实时抓取失败时，按天从这里取真实段落（保证准确、不编造）。
# 想长期不重复，可继续往这里加已核实的真实段落（建议扩到 60~90 条）。
MAO_POOL = [
    {"title": "没有调查，就没有发言权", "excerpt": "你对于那个问题不能解决吗？那末，你就去调查那个问题的现状和它的历史吧！你完全调查明白了，你对那个问题就有解决的办法了。",
     "plain": "大白话：你没去实地摸过情况，就别拍板、别瞎指挥。很多人习惯'我觉得应该这样'，毛选说：先下去看、去问、去把来龙去脉搞清楚，办法自然就出来了。放到今天：别在群里凭印象定方案，先拿到真实数据和一线反馈再说。",
     "source": "《反对本本主义》（1930）"},
    {"title": "星星之火，可以燎原", "excerpt": "它是站在海岸遥望海中已经看得见桅杆尖头了的一只航船，它是立于高山之巅远看东方已见光芒四射喷薄欲出的一轮朝日。",
     "plain": "大白话：现在你力量小、不起眼，别慌。只要方向对、在群众里扎下了根，这点小火苗将来能烧成漫天大火。给创业者、给刚开始做一件大事的人一句话：别因为现在'小'就否定'将来大'。",
     "source": "《星星之火，可以燎原》（1930）"},
    {"title": "枪杆子里面出政权", "excerpt": "以后要非常注意军事，须知政权是由枪杆子中取得的。",
     "plain": "大白话：话糙理不糙——实打实的力量（这里指武装）才是决定谁说了算的根本，光靠嘴皮子和条文争不来主动权。广义理解：你想掌握一件事的主动权，得有能扛事的'硬实力'兜底，不能只停留在说。",
     "source": "八七会议发言（1927）"},
    {"title": "一切反动派都是纸老虎", "excerpt": "看起来，反动派的样子是可怕的，但是实际上并没有什么了不起的力量。从长远的观点看问题，真正强大的力量不是属于反动派，而是属于人民。",
     "plain": "大白话：那些看起来吓人的对手，真较起真来往往外强中干。战略上别被它的架势吓住，但在具体应对上该认真还得认真（毛选也强调'战术上要重视'）。一句话：不怕它，但别轻敌。",
     "source": "同斯特朗的谈话（1946）"},
    {"title": "愚公移山", "excerpt": "下定决心，不怕牺牲，排除万难，去争取胜利。",
     "plain": "大白话：认准一件对的事，就天天干、代代干，不跟困难讲条件。一座大山你这辈子挖不完，但子子孙孙接着挖，总有一天搬走。给所有觉得'这事太大我搞不定'的人：别想一次搬完，先挖第一锄。",
     "source": "七大闭幕词《愚公移山》（1945）"},
    {"title": "实事求是", "excerpt": "‘实事’就是客观存在着的一切事物，‘是’就是客观事物的内部联系，即规律性，‘求’就是我们去研究。",
     "plain": "大白话：别装、别拍脑袋、别照搬书本。先看清摆在眼前的真实情况（实事），再从中找出它本来的规律（是），最后拿这个去办事（求）。今天最怕的不是不会，是'用想象代替事实'。",
     "source": "《改造我们的学习》（1941）"},
    {"title": "十六字诀：敌进我退…", "excerpt": "敌进我退，敌驻我扰，敌疲我打，敌退我追。",
     "plain": "大白话：别跟强势的对手硬碰硬。他进攻你先避其锋芒，他驻扎你骚扰不让他安生，他累了你再出手，他撤退你乘胜追击。核心就一句——用巧劲，不在自己弱势时硬刚。做项目、谈合作、甚至吵架，都讲这个节奏。",
     "source": "游击战方针（井冈山时期）"},
    {"title": "你要知道梨子的滋味，就得亲口吃一吃", "excerpt": "你要有知识，你就得参加变革现实的实践。你要知道梨子的滋味，你就得变革梨子，亲口吃一吃。",
     "plain": "大白话：想搞懂一件事，光看别人说、光读书不够，得亲手去试、去碰、去犯错。梨子甜不甜，别人描述一万遍，不如你自己咬一口。放到今天：想学编程就敲代码，想做自媒体就发一条——别在'准备'里待一辈子。",
     "source": "《实践论》（1937）"},
    {"title": "具体问题具体分析", "excerpt": "马克思主义的最本质的东西，马克思主义的活的灵魂，就在于具体地分析具体的情况。",
     "plain": "大白话：没有放之四海皆准的万能公式。A 公司管用的方法，B 公司可能水土不服；对张三管用的鼓励，对李四可能适得其反。所以别拿一套经验硬套所有事，先看清'这个'情况到底长什么样，再定办法。",
     "source": "《矛盾论》思想（1937）"},
    {"title": "前途是光明的，道路是曲折的", "excerpt": "革命的道路，同世界上一切事物活动的道路一样，总是曲折的，不是笔直的。",
     "plain": "大白话：最后结果会好，但过程一定弯弯绕绕、有起有伏，别指望一路平坦。所以遇到挫折别慌——这不是'要完了'，是'路本来就这 shape'。把眼光放长，把脚步放稳，曲折不等于没前途。",
     "source": "《关于重庆谈判》等论述（1945）"},
    {"title": "群众是真正的英雄", "excerpt": "群众是真正的英雄，而我们自己则往往是幼稚可笑的，不了解这一点，就不能得到起码的知识。",
     "plain": "大白话：真正有办法、有力量的是普通人的集体智慧，不是哪几个'聪明人'拍脑袋。做产品、做管理、做决策，别关起门来当'诸葛亮'，去听一线、听用户、听群众——他们才最知道问题在哪、解在哪。",
     "source": "《<农村调查>的序言和跋》（1941）"},
    {"title": "全心全意为人民服务", "excerpt": "我们这个队伍完全是为着解放人民的，是彻底地为人民的利益工作的。",
     "plain": "大白话：做事的出发点，是对大家有好处，不是为自己谋私利。无论是做官、做产品还是做一个小团队的头，只要时刻问一句'我这是在为谁好'，方向就不容易歪。私利挂帅，路走不长。",
     "source": "《为人民服务》（1944）"},
    {"title": "政策和策略是党的生命", "excerpt": "政策和策略是党的生命，各级领导同志务必充分注意，万万不可粗心大意。",
     "plain": "大白话：光有远大目标不够，'怎么干、走哪条路、分几步走'这些策略决定成败，一步错满盘输。放到个人或公司：愿景谁都会喊，真正拉开差距的是'策略清不清晰、执行对不对路'。方法错了，努力白费。",
     "source": "《关于情况的通报》（1948）"},
    {"title": "在困难的时候，要看到光明", "excerpt": "我们的同志在困难的时候，要看到成绩，要看到光明，要提高我们的勇气。",
     "plain": "大白话：最难、最想放弃的时候，最容易只盯着眼前那点糟。毛选提醒你：抬抬头，看看已经走完的路（成绩）、看看早晚会到的好（光明），勇气就回来了。不是盲目乐观，是别让一时的难，遮住了全貌。",
     "source": "《为人民服务》相关论述（1944）"},
    {"title": "战略上藐视敌人，战术上重视敌人", "excerpt": "我们的战略是'以一当十'，我们的战术是'以十当一'，这是我们制胜敌人的根本法则之一。",
     "plain": "大白话：大方向上要敢想敢干、别被对手吓住（以一当十）；真干的时候要细致、集中优势逐个解决（以十当一）。创业、考试、比赛都一个理：心态上自信，操作上认真。",
     "source": "《中国革命战争的战略问题》（1936）"},
    {"title": "集中优势兵力，各个歼灭敌人", "excerpt": "集中优势兵力、各个歼灭敌人的方法，是人民解放军作战的基本方法。",
     "plain": "大白话：别把力气撒胡椒面。把有限的资源压到最关键的一点上，一口一口吃，比处处设防、处处薄弱强得多。做事、用兵、投简历都讲这个——集中力量办大事。",
     "source": "十大军事原则（1947）"},
    {"title": "兵民是胜利之本", "excerpt": "战争的伟力之最深厚的根源，存在于民众之中。",
     "plain": "大白话：真正能成事的底气和力量，来自最广大的普通人，不在几个'大人物'身上。做产品、做社区、带团队，把一线和群众发动起来，根就扎住了。",
     "source": "《论持久战》（1938）"},
    {"title": "自己动手，丰衣足食", "excerpt": "自己动手，丰衣足食。",
     "plain": "大白话：靠人不如靠己，能自己干的就别等、别伸手。条件再差，动手干起来，日子就能过好。对个人也是：别等资源齐了再开始，先动手，边做边补。",
     "source": "大生产运动号召（1939）"},
    {"title": "不打无准备之仗", "excerpt": "不打无准备之仗，不打无把握之仗，每战都应力求有准备。",
     "plain": "大白话：出手前先把情况摸透、把预案做足，没把握的仗别硬上。放到今天：面试、汇报、创业，先准备再上场，胜算才高。盲目冲，十冲九输。",
     "source": "作战指导原则"},
    {"title": "凡是敌人反对的，我们就要拥护", "excerpt": "凡是敌人反对的，我们就要拥护；凡是敌人拥护的，我们就要反对。",
     "plain": "大白话：立场往往是对照出来的——对手拼命反对的，往往正是你该坚持的；对手拼命鼓吹的，你得警惕。当然不是为反而反，而是借对方的态度校准自己的方向。",
     "source": "《和中央社、扫荡报、新民报三记者的谈话》（1939）"},
    {"title": "世界上怕就怕'认真'二字", "excerpt": "世界上怕就怕'认真'二字，共产党就最讲认真。",
     "plain": "大白话：绝大多数事能不能成，就看你认不认真。认真的人把细节做到位，敷衍的人永远在开头。想把一件事做好，先问问自己够不够认真。",
     "source": "莫斯科会见中国留学生讲话（1957）"},
    {"title": "人不犯我，我不犯人", "excerpt": "人不犯我，我不犯人；人若犯我，我必犯人。",
     "plain": "大白话：我不主动惹事，但你也别来犯我；你要来犯，我一定回击，而且让你记住。做人做事的底线逻辑：和平是争取来的，不是让出来的。",
     "source": "《和中央社、扫荡报、新民报三记者的谈话》（1939）"},
    {"title": "虚心使人进步，骄傲使人落后", "excerpt": "虚心使人进步，骄傲使人落后。",
     "plain": "大白话：肯听、肯学的人一直在涨本事；一觉得自己'行了'就停步的人，很快被超过。带团队、做学问都一样，保持空杯心态才走得远。",
     "source": "《加强相互学习，克服固步自封》（1956）"},
    {"title": "世上无难事，只要肯登攀", "excerpt": "世上无难事，只要肯登攀。",
     "plain": "大白话：很多事看着难，是因为你还没真正下手去攀。只要肯一步步往上爬，原来高不可攀的东西也能踩在脚下。先动起来，难会自动降级。",
     "source": "《水调歌头·重上井冈山》（1965）"},
    {"title": "一万年太久，只争朝夕", "excerpt": "多少事，从来急；天地转，光阴迫。一万年太久，只争朝夕。",
     "plain": "大白话：想做的事别总说'以后再说'。时间不等人，与其等一个完美的'将来'，不如抓住今天先干起来。今天能迈的一步，好过明天画的一百张饼。",
     "source": "《满江红·和郭沫若同志》（1963）"},
    {"title": "风物长宜放眼量", "excerpt": "牢骚太盛防肠断，风物长宜放眼量。",
     "plain": "大白话：遇到糟心事别钻牛角尖、别光顾着抱怨，把眼界放宽、把时间拉长看——很多当下过不去的坎，过阵子回头看根本不算事。格局大一点，内耗就少一点。",
     "source": "《七律·和柳亚子先生》（1949）"},
    {"title": "雄关漫道真如铁，而今迈步从头越", "excerpt": "雄关漫道真如铁，而今迈步从头越。",
     "plain": "大白话：再难啃的关隘、再吓人的障碍，也不过是脚下的路。认准了就从头跨过去，别被'太难了'三个字吓住。每一次从头越，都是一次重生。",
     "source": "《忆秦娥·娄山关》（1935）"},
    {"title": "宜将剩勇追穷寇", "excerpt": "宜将剩勇追穷寇，不可沽名学霸王。",
     "plain": "大白话：趁势头正盛一举把事做成，别因为想'留个好名声'或心软半途收手，结果养虎为患。做事讲究一鼓作气，别在临门一脚时松懈。",
     "source": "《七律·人民解放军占领南京》（1949）"},
    {"title": "军民团结如一人", "excerpt": "军民团结如一人，试看天下谁能敌。",
     "plain": "大白话：把关键的一方力量真正拧成一股绳，就没什么对手挡得住。团队、合伙、家庭都一样——心不齐，本事再大也散；心齐了，小事也能成势。",
     "source": "《杂言诗·八连颂》（1963）"},
    {"title": "外因是条件，内因是根据", "excerpt": "外因是变化的条件，内因是变化的根据，外因通过内因而起作用。",
     "plain": "大白话：环境、机遇这些外部因素只是条件，真正决定你变成什么样的是你自己（内因）。别老怨'环境不好'，先把自个儿这块料炼硬，外因才好发挥作用。",
     "source": "《矛盾论》（1937）"},
    {"title": "读书是学习，使用也是学习", "excerpt": "读书是学习，使用也是学习，而且是更重要的学习。",
     "plain": "大白话：看书长知识，但真刀真枪去干、去碰、去犯错，才是更管用的学习。别把自己关在'准备'里，边做边学比光读不练强十倍。",
     "source": "《中国革命战争的战略问题》（1936）"},
    {"title": "从战争学习战争", "excerpt": "从战争学习战争——这是我们的主要方法。",
     "plain": "大白话：最好的老师就是上手干。你不可能先'学全了'再开始，都是一边做一边摸索出来的。想学游泳就下水，想做项目就开干，在实战里长本事。",
     "source": "《中国革命战争的战略问题》（1936）"},
    {"title": "伤其十指不如断其一指", "excerpt": "对于人，伤其十指不如断其一指；对于敌，击溃其十个师不如歼灭其一个师。",
     "plain": "大白话：分散用力打十下不如集中力气一下打透。想解决问题、想出成果，与其到处浅尝辄止，不如盯住一个痛点往深里打，打出结果。",
     "source": "军事方针论述"},
    {"title": "存人失地，人地皆存", "excerpt": "存人失地，人地皆存；存地失人，人地皆失。",
     "plain": "大白话：别为了保住一时的'地盘''面子'把最宝贵的'人'(核心力量)搭进去。只要人还在、本事还在，失去的能再拿回来；人没了，啥都没了。抓大放小。",
     "source": "解放战争方针论述"},
    {"title": "破坏旧世界，建设新世界", "excerpt": "我们不但善于破坏一个旧世界，我们还将善于建设一个新世界。",
     "plain": "大白话：光会挑毛病、推倒重来不够，真正厉害的是推倒之后还能搭起更好的。批评谁都会，难的是给出建设性的新东西。做产品、带团队同理。",
     "source": "七届二中全会（1949）"},
    {"title": "两个务必", "excerpt": "务必使同志们继续地保持谦虚、谨慎、不骄、不躁的作风，务必使同志们继续地保持艰苦奋斗的作风。",
     "plain": "大白话：越是有点成绩、到了高点，越要提醒自己别飘、别懒。谦虚谨慎让人不掉坑，艰苦奋斗让人不停步。顺境时的自律，决定你能走多远。",
     "source": "七届二中全会（1949）"},
    {"title": "放下包袱，开动机器", "excerpt": "所谓开动机器，就是说，要善于使用思想器官。",
     "plain": "大白话：'放下包袱'是把不必要的担心和面子负担卸掉；'开动机器'是把脑子真正动起来想办法。太多人卡在前者（想太多不敢动），忘了后者（动脑找解法）。",
     "source": "《学习和时局》（1944）"},
    {"title": "惩前毖后，治病救人", "excerpt": "惩前毖后，治病救人。",
     "plain": "大白话：指出过去的错，是为了以后不犯，目的不是整人而是帮人改好，像治病一样。给人提意见、做复盘，出发点该是'让他好'，不是'让他难堪'。",
     "source": "《整顿党的作风》（1942）"},
    {"title": "百花齐放，百家争鸣", "excerpt": "百花齐放，百家争鸣。",
     "plain": "大白话：别搞一言堂，不同的声音、不同的做法都让它长出来，真道理才会在碰撞里显现。团队里、讨论里，容得下不同意见，才容得下真进步。",
     "source": "双百方针（1956）"},
    {"title": "古为今用，洋为中用", "excerpt": "古为今用，洋为中用。",
     "plain": "大白话：老祖宗的东西、外国人好的东西，都不是摆着看的，要拿来为今天、为自己所用。别盲目崇拜也别盲目排斥，有用的就化过来变成自己的。",
     "source": "文艺工作批示（1964）"},
    {"title": "农业的根本出路在于机械化", "excerpt": "农业的根本出路在于机械化。",
     "plain": "大白话：靠人海战术、靠体力总有天花板，用工具、用技术把效率提上去才是根本解。放到任何行业都一样：重复劳动交给工具，人去做更值钱的判断。",
     "source": "关于农业机械化指示"},
    {"title": "时代不同了，男女都一样", "excerpt": "时代不同了，男女都一样。男同志能办到的事情，女同志也能办得到。",
     "plain": "大白话：能力和性别没关系，别用'你是男/女'给人设上限。该给机会给机会，该看本事看本事。一个人的天花板，应该是能力不是性别。",
     "source": "《毛主席语录》记载讲话"},
    {"title": "新陈代谢是宇宙间普遍的永远不可抗拒的规律", "excerpt": "新陈代谢是宇宙间普遍的永远不可抗拒的规律。",
     "plain": "大白话：旧的让位给新的，是天底下最正常的事，别抗拒。无论是一个想法、一个产品还是一种习惯，该更新就更新，抱着旧的不放只会被淘汰。",
     "source": "《矛盾论》思想（1937）"},
    {"title": "矛盾着的双方在一定条件下互相转化", "excerpt": "矛盾着的双方，依据一定的条件，各向着其相反的方面转化。",
     "plain": "大白话：好和坏、强和弱不是钉死的，到了一定条件就会反转。今天弱不代表永远弱，今天顺也别得意——关键看你在创造什么条件。主动权在自己手里。",
     "source": "《矛盾论》（1937）"},
    {"title": "感觉到了的东西我们不能立刻理解它", "excerpt": "感觉到了的东西，我们不能立刻理解它，只有理解了的东西才更深刻地感觉它。",
     "plain": "大白话：光经历、光有感觉不够，得想明白背后的道理，才算真懂；真懂了之后，再回头看那件事，感受会深得多。多问一句'为什么'，体验才升值。",
     "source": "《实践论》（1937）"},
    {"title": "真理的标准只能是社会的实践", "excerpt": "真理的标准只能是社会的实践。",
     "plain": "大白话：一个想法对不对，嘴上争没用，拿到现实里去试、去看结果才是准绳。别沉迷'我觉得对'，让实践来打分。行不行，做出来才知道。",
     "source": "《实践论》（1937）"},
    {"title": "革命不是请客吃饭", "excerpt": "革命不是请客吃饭，不是做文章，不是绘画绣花，不能那样雅致，那样从容不迫，文质彬彬，那样温良恭俭让。",
     "plain": "大白话：要动真格的事，不能端着、不能只讲究体面慢悠悠。该果断时就得打破舒服圈，下狠手。温良恭俭让适合待客，不适合破局。",
     "source": "《湖南农民运动考察报告》（1927）"},
    {"title": "夺取全国胜利，这只是万里长征走完了第一步", "excerpt": "夺取全国胜利，这只是万里长征走完了第一步。",
     "plain": "大白话：别把一个小成就当终点。你刚拿下的那点成绩，充其量是长征的第一步，后面路还长。越到高处越要清醒，胜利之后才是更难的功课。",
     "source": "七届二中全会（1949）"},
    {"title": "我们共产党人好比种子，人民好比土地", "excerpt": "我们共产党人好比种子，人民好比土地。我们到了一个地方，就要同那里的人民结合起来，在人民中间生根、开花。",
     "plain": "大白话：再好的想法、再强的人，脱离了他扎根的土壤（用户、群众、一线）也活不了。想成事，就得沉下去和真正使用你东西的人绑在一起。",
     "source": "《关于重庆谈判》（1945）"},
    {"title": "扫帚不到，灰尘照例不会自己跑掉", "excerpt": "扫帚不到，灰尘照例不会自己跑掉。",
     "plain": "大白话：问题不会自己消失，你不动手去清，它就一直在那堆着。想解决的事，得主动去'扫'，指望它自动好转只是自欺。动手才有干净。",
     "source": "《抗日战争胜利后的时局和我们的方针》（1945）"},
    {"title": "团结—批评—团结", "excerpt": "从团结的愿望出发，经过批评或者斗争使矛盾得到解决，从而在新的基础上达到新的团结。",
     "plain": "大白话：和人闹了矛盾，出发点该是'还想好好一起干'，指出问题是为了解决、不是为了散伙，解决了反而更铁。带着善意去提意见，关系才越处越好。",
     "source": "处理人民内部矛盾的公式"},
    {"title": "我们的目标一定能够达到", "excerpt": "我们的目的一定要达到。我们的目的一定能够达到。",
     "plain": "大白话：认准的目标，咬住就不松。不是喊口号，是一次次小的'达到'攒出来的笃定。先信它能成，再去把它做成。",
     "source": "开幕词讲话（1956）"},
    {"title": "世上决没有无缘无故的爱，也没有无缘无故的恨", "excerpt": "世上决没有无缘无故的爱，也没有无缘无故的恨。",
     "plain": "大白话：别人的态度很少是突然的，背后都有原因。遇到人捧你或踩你，先别飘也别怒，想想'他为什么'——看透动机，才不会被人牵着走。",
     "source": "《在延安文艺座谈会上的讲话》（1942）"},
    {"title": "我们讨论问题，应当从实际出发", "excerpt": "我们讨论问题，应当从实际出发，不是从定义出发。",
     "plain": "大白话：解决问题别从'书本上说该怎么'开始，而从'眼前实际长啥样'开始。先看清真实情况，再找办法，比抱着教条空转强得多。",
     "source": "《在延安文艺座谈会上的讲话》（1942）"},
    {"title": "批评和自我批评", "excerpt": "有无认真的自我批评，也是我们和其他政党互相区别的显著的标志之一。",
     "plain": "大白话：能自己照镜子、敢认错、也敢给别人提意见，是一个组织（或一个人）能变好的标志。总觉得自己全对的人，进步空间其实早已封死。",
     "source": "《论联合政府》（1945）"},
    {"title": "路线是个纲，纲举目张", "excerpt": "路线是个纲，纲举目张。",
     "plain": "大白话：先把最关键的'主线''方向'定准，其他零碎的事自然就顺了。别一头扎进琐事，先抓住那根提起来整张网都开的'纲'。",
     "source": "工作指导论述"},
]


# =====================================================================
# 工具函数
# =====================================================================

def date_seed(date_str):
    return int(hashlib.sha256(date_str.encode("utf-8")).hexdigest(), 16)


def _atomic_write_json(path, data, *, indent=2):
    """先写同目录临时文件，再 os.replace；读者永远看不到写了一半的 JSON。"""
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, exist_ok=True)
    tmp_path = os.path.abspath(path) + ".tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8", newline="\n") as f:
            json.dump(data, f, ensure_ascii=False, indent=indent)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, path)
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def load_history(path=None):
    """读取历史选题账本：[{date, psychology, mao}, ...]；文件不存在返回空列表。"""
    try:
        with open(path or HISTORY, "r", encoding="utf-8") as f:
            items = json.load(f)
        return items if isinstance(items, list) else []
    except (FileNotFoundError, ValueError):
        return []


def recent_titles(history, date_str, days=AVOID_DAYS):
    """取 [date_str - days, date_str) 内已用过的标题，用于避重。

    只统计目标日期之前的记录：这样同一天重跑（或补跑往期）时结果稳定，
    不会被当天上一次生成或未来日期的历史干扰。
    """
    cutoff = (datetime.date.fromisoformat(date_str)
              - datetime.timedelta(days=days)).isoformat()
    psy, mao, mao_keys = set(), set(), set()
    for it in history:
        if cutoff <= it.get("date", "") < date_str:
            if it.get("psychology"):
                psy.add(it["psychology"])
            if it.get("mao"):
                mao.add(it["mao"])
            if it.get("mao_key"):
                mao_keys.add(it["mao_key"])
    return psy, mao, mao_keys


def save_history(history, date_str, psy_title, mao_title, mao_key="", path=None):
    """按天 upsert 一条记录，只保留最近 120 天。"""
    history = [it for it in history if it.get("date") != date_str]
    history.append({"date": date_str, "psychology": psy_title, "mao": mao_title,
                    "mao_key": mao_key})
    history.sort(key=lambda x: x.get("date", ""))
    history = history[-120:]
    try:
        _atomic_write_json(path or HISTORY, history)
    except OSError as e:
            print(f"[历史] 写入失败（不影响今日内容）：{e}", file=sys.stderr)


def pick(pool, date_str, avoid=None):
    """按日期哈希取值；若撞上近期已用条目，则线性探测下一个未用条目。

    为什么不用纯哈希：池子只有几十条，sha256 % len 会在几周内反复撞车
    （实测 09-13 与 09-15 毛选重复）。线性探测保证同一窗口内不重复。
    """
    avoid = avoid or set()
    n = len(pool)
    start = date_seed(date_str) % n
    for i in range(n):
        item = pool[(start + i) % n]
        if item.get("title") not in avoid:
            return item
    return pool[start]  # 池子被避重列表占满时退回原值


def strip_md(text):
    """去掉 LLM 爱加的 markdown 标记（# * ` 等），返回干净纯文本。"""
    if not text:
        return text
    text = re.sub(r"[#*`>_~]", "", text)
    return re.sub(r"\s+", " ", text).strip()


def norm_plain(p):
    """去掉可能多余的'大白话：'前缀，避免和网页里的标签重复。"""
    if not p:
        return p
    return re.sub(r"^\s*大白话[：:]\s*", "", p).strip()


def _decode_html(raw):
    """marxists.org 中文页多为 GBK/GB2312 编码，直接用 utf-8 会解出乱码；utf-8 失败回退 gb18030。"""
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("gb18030", errors="ignore")


def try_fetch(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "daily-apk-demo/3.0"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return _decode_html(resp.read())
    except Exception:
        return None


def call_llm(system, user):
    """OpenAI 兼容接口。无密钥或失败返回 None。LLM 只用于写'大白话'，不生成源文。"""
    if not LLM_API_KEY:
        return None
    body = json.dumps({
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.8,
    }).encode("utf-8")
    req = urllib.request.Request(
        LLM_BASE_URL.rstrip("/") + "/chat/completions",
        data=body,
        headers={"Authorization": "Bearer " + LLM_API_KEY,
                 "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data["choices"][0]["message"]["content"].strip()
    except Exception:
        return None


# 真实文库索引（marxists.org）。URL 需在目标环境核实；任何失败都回退内置真实库。
MAO_CORPUS_URLS = [
    "https://www.marxists.org/chinese/maozedong/marxist.org-chinese-mao-19300105.htm",
    "https://www.marxists.org/chinese/maozedong/marxist.org-chinese-mao-19370503.htm",
    "https://www.marxists.org/chinese/maozedong/marxist.org-chinese-mao-19440412.htm",
    "https://www.marxists.org/chinese/maozedong/marxist.org-chinese-mao-19450110.htm",
]


def mao_fingerprint(excerpt):
    """毛选去重指纹：去掉标点空白后取前 24 个汉字。

    为什么需要：online 模式下毛选标题恒为「毛选精选（真实文库）」，
    只比标题等于没比（实测 09-19 与 10-02 抽到同一段原文）。
    """
    if not excerpt:
        return ""
    s = re.sub(r"[\s，。、；：！？「」《》（）\"'“”‘’…—\-]", "", excerpt)
    return s[:24]


def _extract_candidates(html, limit=15):
    """从一篇真实文库 HTML 里抽出若干条候选原文（按'有论断味'打分降序）。

    只做抽取与排序，绝不改写原文。
    """
    text = re.sub(r"<script.*?</script>", " ", html, flags=re.S)
    text = re.sub(r"<style.*?</style>", " ", text, flags=re.S)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    # 优先选有启示、指导、论断性质的句子；避开“华北事变指1935年……”这类纯历史定义句。
    sentences = [s.strip() for s in re.split(r"[。！？]", text) if s.strip()]
    guidance = [
        "要", "应该", "必须", "只能", "只有", "只要", "就是", "不要", "不能", "敢于", "勇于",
        "坚持", "保持", "注意", "重视", "反对", "提倡", "相信", "依靠", "发动", "组织", "领导",
        "团结", "联系", "实事求是", "调查研究", "没有调查", "一切", "真正的", "根本", "基础",
        "关键", "核心", "灵魂", "方向", "道路", "前途", "办法", "方针", "政策", "策略", "战术",
        "战略", "斗争", "革命", "群众", "人民", "党", "军队", "干部", "阶级", "帝国主义",
        "资本主义", "封建主义", "官僚资本主义", "和平", "战争", "统一", "独立", "自由", "解放",
        "自力更生", "艰苦奋斗", "为人民服务", "不会", "不可", "应当", "须得", "务必",
        "定要", "总要", "均须", "都应", "统统", "一律", "一概", "完全", "彻底",
    ]
    scored = []
    for s in sentences:
        cn = sum(1 for c in s if "\u4e00" <= c <= "\u9fff")
        if cn < 25 or len(s) > 220:
            continue
        score = sum(3 for w in guidance if w in s) - sum(1 for c in s if c.isdigit())
        scored.append((score, s))
    scored.sort(key=lambda x: -x[0])
    return [s + "。" for _, s in scored[:limit]]


def fetch_real_mao(date_str, avoid_keys=None):
    """从真实文库按天取一段真实毛选原文。返回 {title, excerpt, source} 或 None。

    避重策略（2026-10-02 修）：URL 只有 4 篇、早先每篇固定只取 1 句 → 实际只有
    4 种内容，必然重复。现在改为「每篇取多条候选 + URL 与候选双层线性探测」，
    用原文指纹（前 24 字）避开近 45 天已用段落。
    注意：只取真实文本，绝不生成。
    """
    avoid_keys = avoid_keys or set()
    n_url = len(MAO_CORPUS_URLS)
    start_url = date_seed(date_str) % n_url
    for u_off in range(n_url):
        url = MAO_CORPUS_URLS[(start_url + u_off) % n_url]
        html = try_fetch(url)
        if not html:
            continue
        cands = _extract_candidates(html)
        if not cands:
            continue
        start = date_seed(date_str) % len(cands)
        for i in range(len(cands)):
            ex = cands[(start + i) % len(cands)]
            if mao_fingerprint(ex) not in avoid_keys:
                return {"title": "毛选精选（真实文库）", "excerpt": ex,
                        "source": "marxists.org 真实文库", "source_url": url}
    # 全部候选都撞车（或抓取全失败）：兜底取最长连续中文段中间窗口
    html = try_fetch(MAO_CORPUS_URLS[start_url])
    if html:
        text = re.sub(r"<[^>]+>", " ", html)
        runs = re.findall(r"[\u4e00-\u9fff]+", text)
        runs = [r for r in runs if len(r) >= 30]
        if runs:
            body = max(runs, key=len)
            s = max(0, len(body) // 2 - 60)
            excerpt = body[s:s + 120].strip()
            if excerpt:
                return {"title": "毛选精选（真实文库）", "excerpt": excerpt + "。",
                        "source": "marxists.org 真实文库",
                        "source_url": MAO_CORPUS_URLS[start_url]}
    return None


def gen_mao_plain(excerpt):
    """LLM 只为真实毛选段落写大白话 + 对当代年轻人的启示。源文已确定，LLM 不改写。
    返回 {"plain": ..., "insight": ...} 或 None。"""
    sys_p = "你用通俗易懂的'大白话'解释一段《毛泽东选集》原文，面向普通读者，" \
            "结合今天的生活/工作场景，200字内；然后再写一段'对当代年轻人的启示'" \
            "（100字内，具体可落地，不要空话套话）。纯文本输出，" \
            "绝对不要使用 ** # * ` 等任何 markdown 符号。" \
            "格式：先写'大白话：……'，另起一行写'启示：……'。不要编造出处。"
    r = call_llm(sys_p, "请用大白话解释这段毛选，并给出对当代年轻人的启示：\n" + excerpt)
    if not r:
        return None
    r = strip_md(r)
    m_ins = re.search(r"启示[：:]\s*", r)
    if m_ins:
        plain_text = re.sub(r"^大白话[：:]\s*", "", r[:m_ins.start()].strip())
        insight_text = r[m_ins.end():].strip()
    else:
        plain_text = re.sub(r"^大白话[：:]\s*", "", r).strip()
        insight_text = ""
    return {"plain": plain_text, "insight": insight_text}


def _parse_field(raw, marker, next_markers):
    """按 marker 切出字段值，遇到 next_markers 中任意一个即停止。"""
    pat = re.escape(marker) + r"[：:]\s*"
    m = re.search(pat, raw)
    if not m:
        return None
    start = m.end()
    end = len(raw)
    for nm in next_markers:
        n = re.search(re.escape(nm) + r"[：:]\s*", raw[start:])
        if n:
            end = start + n.start()
            break
    return raw[start:end].strip()


def gen_psychology(date_str, avoid=None):
    """每天一条新鲜的心理/哲学概念 + 大白话 + 今日一用 + 思考题；失败回退精选库。"""
    avoid = avoid or set()
    sys_p = "每天给用户一条心理学或哲学概念。纯文本，绝对不要使用任何 markdown 符号" \
            "（不要出现 ** # * ` 等）。格式必须严格为以下字段，每个字段单独一行，" \
            "字段名后必须跟中文冒号'：'：\n" \
            "概念名：（简短概念名，2~10字）\n" \
            "一句话解释：（一句话解释这个概念，50字内）\n" \
            "大白话：（结合生活场景的解释，200字内）\n" \
            "今日一用：（今天可以立刻做的一个具体小动作，100字内，不要空话套话）\n" \
            "思考题：（一个引导自我观察的问题，50字内）\n" \
            "出处（可选）：（概念来源，可有可无）\n" \
            "不要重复常见套话，力求新鲜易懂。"
    fields = ["一句话解释", "大白话", "今日一用", "启示", "思考题", "出处"]
    ban_hint = ("。注意：近期已经讲过这些概念，绝对不要重复，也不要换汤不换药地讲同一个概念："
                + "、".join(sorted(avoid))[:400]) if avoid else ""
    raw = None
    for attempt in range(2):  # 撞车就带着更强的措辞再要一次
        candidate = call_llm(sys_p, "今天是" + date_str + "，请给一条今天的概念。" + ban_hint)
        if not candidate:
            break
        raw = candidate
        t = _parse_field(strip_md(raw), "概念名", fields)
        if not t or t not in avoid:
            break
        raw = None
        ban_hint = (f"。你刚刚给的「{t}」近期已经讲过了，必须换一个完全不同的概念，"
                    "不要只是换个说法。" + ban_hint)
    if not raw:
        return pick(PSYCHOLOGY_POOL, date_str, avoid), "offline"
    raw = strip_md(raw)

    title = _parse_field(raw, "概念名", fields)
    content = _parse_field(raw, "一句话解释", fields)
    plain_text = _parse_field(raw, "大白话", ["今日一用", "启示", "思考题", "出处"])
    action_text = (_parse_field(raw, "今日一用", ["启示", "思考题", "出处"])
                   or _parse_field(raw, "启示", ["思考题", "出处"]) or "")
    question_text = _parse_field(raw, "思考题", ["出处"]) or ""

    # 兜底：任何字段缺失时，用老式第一行/剩余行拆分，保证不空
    if not title:
        first = re.split(r"大白话[：:]|一句话解释[：:]", raw)[0].strip()
        title = first.splitlines()[0][:40] if first else "今日心理哲学"
    if not content:
        concept = re.split(r"大白话[：:]|一句话解释[：:]", raw)[0].strip()
        concept = re.sub(r"^\s*概念名[：:]\s*", "", concept)
        content = "\n".join(concept.splitlines()[1:])[:160] if "\n" in concept else concept

    # 内容质量闸门：关键字段不完整就回退精选库，不把半成品写上线
    if not content or len((plain_text or "").strip()) < 20:
        return pick(PSYCHOLOGY_POOL, date_str, avoid), "offline"
    return {"title": title[:40], "content": content[:160], "plain": plain_text or "",
            "action": action_text.strip(), "question": question_text.strip(),
            "insight": action_text.strip(), "source": "LLM 实时生成"}, "online"


# 精选库的“今日一用”：给最常见的几个概念写具体动作，其余走通用模板
PSY_ACTIONS = {
    "心流（Flow）": "把今天最重要的一件事拆成“比现有能力难一点点”的小目标，关掉通知专注做 25 分钟。",
    "损失厌恶（Loss Aversion）": "做决定前写两句：我在怕失去什么？如果没有这份害怕，我还会这样选吗？",
    "自我实现预言（Self-fulfilling Prophecy）": "今天把一句“我不行”改写成“我还没学会，下一步先做……”，然后真的去做那一步。",
    "邓宁-克鲁格效应（Dunning-Kruger）": "挑一个你觉得自己“已经懂了”的小主题，试着讲给外行听；卡壳的地方就是该补的课。",
    "认知重构（Cognitive Restructuring）": "下次情绪上来时，先写下脑中的那句话，再问自己：这是事实，还是我的脑补？",
    "成长型思维（Growth Mindset）": "今天遇到一个小挫折时，把“我不擅长”改成“我还没掌握”，再补一个 10 分钟的练习。",
    "斯多葛控制二分法": "把此刻的烦恼列成两栏：能控制的、控制不了的；只对第一栏写一个下一步动作。",
    "峰终定律（Peak-End Rule）": "给今天安排一个让你期待的小高光，并在结束前认真收个尾：一句感谢、一次整理或一段散步。",
    "锚定效应（Anchoring）": "今天遇到一个报价或“原价”时，先不看它，自己独立估一个数，再比较差距。",
    "认知失调（Cognitive Dissonance）": "察觉自己为某个行为找理由时，先停三秒，只问：我真正想要的结果是什么？",
    "破窗效应（Broken Windows）": "挑身边一个最小的失序——桌面、未读消息或拖延的小事——今天就修好它。",
    "情绪粒度（Emotional Granularity）": "现在给情绪起一个更精确的名字，比如“委屈”“失望”或“担心”，再写一句它想提醒你什么。",
    "自我决定论（Self-Determination）": "挑一件今天要做的事，写下它如何满足自主、胜任或联结中的一项，再决定投入多少。",
    "社会认同（Social Proof）": "今天的某个选择，先问一句：这是我想要的，还是因为大家都在做？",
}


def infer_tags(kind, title, plain=""):
    text = f"{title} {plain}"
    if kind == "psychology":
        base = "心理"
        groups = [
            ("情绪", ["情绪", "焦虑", "恐惧", "倦怠", "痛苦", "压力", "开心", "难受"]),
            ("决策", ["决策", "判断", "选择", "偏差", "锚定", "损失", "拖延", "沉没", "效应"]),
            ("成长", ["成长", "思维", "能力", "心流", "动机", "自律", "目标", "习惯", "学习"]),
            ("关系", ["社会", "关系", "认同", "沟通", "从众", "群体", "他人", "倾听"]),
            ("自我", ["自我", "认知", "自尊", "身份", "意义", "幸福", "价值"]),
        ]
    else:
        base = "毛选"
        groups = [
            ("实践", ["实践", "调查", "实际", "试验", "行动", "动手", "做到"]),
            ("方法", ["矛盾", "分析", "方法", "战略", "战术", "计划", "路线", "关键", "问题"]),
            ("心态", ["谦虚", "谨慎", "艰苦奋斗", "乐观", "困难", "胜利", "包袱", "批评"]),
            ("人民", ["人民", "群众", "团结", "服务", "同志", "基层"]),
            ("学习", ["学习", "知识", "理论", "研究", "改造", "本领"]),
        ]
    tags = [base]
    for tag, words in groups:
        if any(w in text for w in words):
            tags.append(tag)
        if len(tags) >= 3:
            break
    return tags


def default_question(kind, title):
    if kind == "psychology":
        return f"今天哪一刻，你看到了「{title}」的影子？"
    return f"最近哪件事，可以用「{title}」换一种做法？"


def default_action(kind, title, insight=""):
    insight = (insight or "").strip()
    if insight:
        return insight
    if kind == "psychology":
        return f"今天挑一件正在做的事，用「{title}」的角度观察一次自己的反应，并记下一个下一步动作。"
    return f"今天遇到一个小问题时，先按「{title}」的思路想一遍，再决定下一步。"


def enrich_card(card, kind, origin):
    """给新旧卡片补齐 schema v2 字段；origin=online 表示大白话由 LLM 实时生成。"""
    d = dict(card)
    title = str(d.get("title", "")).strip()
    d["title"] = title
    d["plain"] = norm_plain(str(d.get("plain", "") or ""))
    if kind == "psychology":
        d["content"] = str(d.get("content", "") or "").strip()
    else:
        d["excerpt"] = str(d.get("excerpt", "") or "").strip()
    insight = str(d.get("insight", "") or "").strip()
    d["insight"] = insight
    action = str(d.get("action", "") or "").strip()
    if not action and kind == "psychology":
        action = PSY_ACTIONS.get(title, "")
    if not action:
        action = default_action(kind, title, insight)
    d["action"] = action[:800]
    d["question"] = (str(d.get("question", "") or "").strip()
                     or default_question(kind, title))[:240]
    d["source"] = str(d.get("source", "") or "").strip()
    d["source_url"] = str(d.get("source_url", "") or "").strip()
    d["tags"] = list(d.get("tags") or [])[:8] or infer_tags(kind, title, d["plain"])
    d["plain_ai"] = bool(origin == "online")
    return d


def _normalize_entry(payload):
    """把旧版 data.json / archive entry 升级到 schema v2（迁移时按离线解读处理）。"""
    date_str = str(payload.get("date", ""))
    source = payload.get("source") if payload.get("source") in ("online", "mixed", "offline") else "offline"
    mode = payload.get("mode") if payload.get("mode") in ("live", "curated") else "curated"
    generated_at = payload.get("generated_at") or f"{date_str}T00:00:00"
    entry = {
        "schema_version": SCHEMA_VERSION,
        "date": date_str,
        "generated_at": generated_at,
        "mode": mode,
        "source": source,
        "psychology": enrich_card(payload.get("psychology", {}), "psychology", "offline"),
        "mao": enrich_card(payload.get("mao", {}), "mao", "offline"),
    }
    return entry


def _load_archive_entries(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    raw_entries = data.get("entries", []) if isinstance(data, dict) else []
    valid = []
    for raw in raw_entries:
        if not isinstance(raw, dict):
            continue
        candidate = raw if not validate_entry(raw) else _normalize_entry(raw)
        if not validate_entry(candidate):
            valid.append(candidate)
    valid.sort(key=lambda x: x.get("date", ""))
    return valid[-365:]


def beijing_today():
    """按北京时间（UTC+8）取日期，避免服务器时区导致“今天”错位。"""
    return datetime.datetime.now(BEIJING_TZ).date()


def generate(date_str=None, mode=None, *, output=None, archive_path=None,
             history_path=None, offline=False, now=None, date_obj=None,
             dry_run=False, stdout_mode=False):
    global _LOG_TO_STDERR
    _LOG_TO_STDERR = bool(stdout_mode)
    """生成当天数据并写入 data.json、archive.json、history.json。

    所有路径/日期/模式均可注入，便于在 CI 与单测中确定性运行。
    """
    today = date_obj or beijing_today()
    date_str = date_str or today.isoformat()
    try:
        datetime.date.fromisoformat(date_str)
    except ValueError as exc:
        raise ValueError(f"日期格式错误（需要 YYYY-MM-DD）：{date_str}") from exc
    mode = "curated" if offline else (mode or MODE)
    if mode not in ("live", "curated"):
        raise ValueError(f"未知模式：{mode}")
    output_path = output or OUTPUT
    archive_file = archive_path or ARCHIVE
    history_file = history_path or HISTORY
    now = now or datetime.datetime.now().replace(microsecond=0)
    log(f"[模式] MODE={mode}  日期={date_str}")

    # —— 历史账本：算出近 45 天用过的标题，两条栏目都拿来避重 ——
    history = load_history(history_file)
    avoid_psy, avoid_mao, avoid_mao_keys = recent_titles(history, date_str)
    log(f"[避重] 近{AVOID_DAYS}天已用 心理{len(avoid_psy)}条 / 毛选{len(avoid_mao)}条"
        f"（原文指纹{len(avoid_mao_keys)}条）")

    # —— 心理哲学 ——
    if mode == "curated":
        psychology, psy_src = pick(PSYCHOLOGY_POOL, date_str, avoid_psy), "offline"
        log(f"[心理哲学] 精选库 -> {psychology['title']}")
    else:
        psychology, psy_src = gen_psychology(date_str, avoid_psy)
        log(f"[心理哲学] {'LLM实时' if psy_src=='online' else '回退精选库'} -> {psychology['title']}")

    # —— 毛选（真实文库轮换；LLM 只写大白话）——
    if mode == "curated":
        mao, mao_src = pick(MAO_POOL, date_str, avoid_mao), "offline"
        log(f"[毛选] 精选库 -> {mao['title']}")
    else:
        real = fetch_real_mao(date_str, avoid_mao_keys)
        if real:
            plain = gen_mao_plain(real["excerpt"])
            if plain:
                mao = {**real, "plain": plain["plain"], "insight": plain.get("insight", "")}
                mao_src = "online"
                log(f"[毛选] 真实文库+LLM大白话 -> {real['excerpt'][:18]}…")
            else:
                # 抓到真实原文但 LLM 没出大白话：回退内置库同种子条目，保证有准确大白话
                mao = pick(MAO_POOL, date_str, avoid_mao)
                mao_src = "offline"  # 大白话回退内置，按离线解读展示
                log(f"[毛选] 真实文库取到原文，大白话回退内置 -> {mao['title']}")
        else:
            mao = pick(MAO_POOL, date_str, avoid_mao)
            mao_src = "offline"
            log(f"[毛选] 抓取失败，回退真实段落库 -> {mao['title']}")

    online_count = sum(src == "online" for src in (psy_src, mao_src))
    overall = "online" if online_count == 2 else ("mixed" if online_count == 1 else "offline")
    payload = {
        "schema_version": SCHEMA_VERSION,
        "date": date_str,
        "generated_at": now.isoformat(timespec="seconds"),
        "mode": mode,
        "source": overall,
        "psychology": enrich_card(psychology, "psychology", psy_src),
        "mao": enrich_card(mao, "mao", mao_src),
    }
    errors = validate_entry(payload)
    if errors:
        raise ValueError("生成内容未通过校验，未覆盖旧数据：\n  - " + "\n  - ".join(errors))

    # —— 往期归档：若还没有归档，先把当前线上旧数据迁移进来 ——
    entries = _load_archive_entries(archive_file)
    if not entries and os.path.exists(output_path):
        try:
            with open(output_path, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except (OSError, ValueError):
            existing = None
        if isinstance(existing, dict):
            candidate = existing if not validate_entry(existing) else _normalize_entry(existing)
            if not validate_entry(candidate):
                entries = [candidate]
    entries = [e for e in entries if e.get("date") != date_str]
    entries.append(payload)
    entries.sort(key=lambda e: e.get("date", ""))
    entries = entries[-365:]
    archive_obj = {
        "schema_version": SCHEMA_VERSION,
        "updated_at": now.isoformat(timespec="seconds"),
        "entries": entries,
    }
    archive_errors = validate_archive(archive_obj)
    if archive_errors:
        raise ValueError("归档未通过校验，未覆盖旧数据：\n  - " + "\n  - ".join(archive_errors))

    if stdout_mode:
        json.dump(payload, sys.stdout, ensure_ascii=False, indent=2)
        sys.stdout.write("\n")
        return payload
    if dry_run:
        log(f"[dry-run] 未写入任何文件：{date_str} | {psychology.get('title')} / "
            f"{mao.get('title')} | source={overall} | archive={len(entries)} 天")
        return payload

    _atomic_write_json(output_path, payload)
    _atomic_write_json(archive_file, archive_obj)
    save_history(history, date_str, psychology.get("title", ""), mao.get("title", ""),
                 mao_fingerprint(mao.get("excerpt", "")), path=history_file)
    log(f"写入 {output_path}（source={overall}）；归档 {len(entries)} 天。")
    return payload


def main(argv=None):
    parser = argparse.ArgumentParser(description="每日一思内容生成器")
    parser.add_argument("--version", action="version", version=f"%(prog)s {GENERATOR_VERSION}")
    parser.add_argument("--date", help="指定日期 YYYY-MM-DD（默认今天）")
    parser.add_argument("--mode", choices=("live", "curated"), help="生成模式（默认取 GEN_MODE 或 live）")
    parser.add_argument("--offline", action="store_true", help="仅用内置精选库（等价 --mode curated）")
    parser.add_argument("--output", help="data.json 输出路径")
    parser.add_argument("--archive", help="archive.json 输出路径")
    parser.add_argument("--history", help="history.json 路径")
    parser.add_argument("--dry-run", action="store_true", help="预演：校验并打印摘要，不写入任何文件")
    parser.add_argument("--stdout", action="store_true", help="把生成的 JSON 打印到标准输出，不写入文件")
    args = parser.parse_args(argv)
    generate(args.date, args.mode, output=args.output, archive_path=args.archive,
             history_path=args.history, offline=args.offline,
             dry_run=args.dry_run, stdout_mode=args.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())

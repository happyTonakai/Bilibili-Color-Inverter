class BilibiliColorInverter {
  constructor() {
    this.isInverted = false;
    this.currentUPID = null;
    this.currentVideoId = null;
    this.videoElements = new Set();
    this.inversionStyles = new Set();
    this.debugMode = false; // 生产环境中关闭调试日志
    this._buttonMouseEnter = null;
    this._buttonMouseLeave = null;
    this.init();
  }

  log(message, type = 'info') {
    if (this.debugMode || type === 'error') {
      const prefix = type === 'error' ? '❌' : 'ℹ️';
      console.log(`Bilibili Color Inverter ${prefix}: ${message}`);
    }
  }

  init() {
    this.loadState().then(() => {
      this.createFloatingButton();
      this.setupMessageListener();
      this.setupPageListener(); // 新增：监听页面变化
    }).catch((error) => {
      this.log(`初始化失败: ${error}`, 'error');
    });
  }

  setupPageListener() {
    // 1. 监听页面导航事件（浏览器前进后退）
    window.addEventListener('popstate', () => {
      this.log('检测到浏览器导航变化', 'info');
      setTimeout(() => this.handleVideoChange(), 100);
    });

    // 2. 监听URL hash变化
    window.addEventListener('hashchange', () => {
      this.log('检测到URL hash变化', 'info');
      setTimeout(() => this.handleVideoChange(), 100);
    });

    // 3. 监听页面可见性变化（用户切换标签页回来）
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.log('页面重新获得焦点，检测UP主信息', 'info');
        setTimeout(() => this.handleVideoChange(), 300);
      }
    });

    // 4. 监听页面加载完成（初始加载或刷新）
    window.addEventListener('load', () => {
      this.log('页面加载完成，检测UP主信息', 'info');
      setTimeout(() => this.handleVideoChange(), 500);
    });

    // 5. 监听Bilibili视频区域的DOM变化（最直接的切换检测）
    const videoObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              // 检查新添加的元素是否与视频相关
              if (node.querySelector?.('video') || 
                  node.classList?.contains('bpx-player') ||
                  node.classList?.contains('player-container') ||
                  node.id?.includes('bili') ||
                  node.classList?.contains('video-card') ||
                  node.classList?.contains('bpx-player-container')) {
                
                this.log('检测到视频元素变化，重新检测UP主', 'info');
                setTimeout(() => this.handleVideoChange(), 200);
              }
            }
          });
        }
      });
    });

    // 开始监听所有相关的容器
    videoObserver.observe(document.body, {
      childList: true,
      subtree: true
    });

    // 6. 拦截History API调用（单页应用导航）
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;
    const self = this;
    
    history.pushState = function(...args) {
      const result = originalPushState.apply(this, args);
      setTimeout(() => {
        self.log('检测到pushState导航变化', 'info');
        self.handleVideoChange();
      }, 50);
      return result;
    };
    
    history.replaceState = function(...args) {
      const result = originalReplaceState.apply(this, args);
      setTimeout(() => {
        self.log('检测到replaceState导航变化', 'info');
        self.handleVideoChange();
      }, 50);
      return result;
    };

    // 7. 监听视频卡片点击（Bilibili内部导航）
    this.setupVideoCardListener();

    // 8. 监听播放器内容变化
    this.setupPlayerChangeListener();
  }

  setupVideoCardListener() {
    // 监听视频卡片的点击事件
    document.addEventListener('click', (e) => {
      const videoCard = e.target.closest('a[href*="/video/"], .video-card, .video-item, [data-v-0a3b9c84]');
      if (videoCard) {
        this.log('检测到视频卡片点击，准备处理视频切换', 'info');
        // 延迟执行，让页面有时间加载新内容
        setTimeout(() => this.handleVideoChange(), 800);
      }
    });

    // 监听搜索结果中的视频链接点击
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href*="bilibili.com/video/"]');
      if (link) {
        this.log('检测到搜索结果中的视频链接点击', 'info');
        setTimeout(() => this.handleVideoChange(), 800);
      }
    });
  }

  setupPlayerChangeListener() {
    // 监听播放器容器变化
    const playerObserver = new MutationObserver((mutations) => {
      let hasSignificantChange = false;
      
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          // 检查是否有播放器相关元素被替换
          const oldPlayer = Array.from(mutation.removedNodes || []).find(node => 
            node.nodeType === Node.ELEMENT_NODE && (
              node.querySelector?.('video') ||
              node.classList?.contains('bpx-player') ||
              node.classList?.contains('player-container')
            )
          );
          
          const newPlayer = Array.from(mutation.addedNodes || []).find(node => 
            node.nodeType === Node.ELEMENT_NODE && (
              node.querySelector?.('video') ||
              node.classList?.contains('bpx-player') ||
              node.classList?.contains('player-container')
            )
          );
          
          if (oldPlayer && newPlayer) {
            hasSignificantChange = true;
          }
        }
      });
      
      if (hasSignificantChange) {
        this.log('检测到播放器内容显著变化，处理视频切换', 'info');
        setTimeout(() => this.handleVideoChange(), 500);
      }
    });

    // 监听播放器相关容器
    const playerContainers = document.querySelectorAll('.bpx-player-container, .player-container, .video-player');
    playerContainers.forEach(container => {
      playerObserver.observe(container, {
        childList: true,
        subtree: true
      });
    });
  }

  handleVideoChange() {
    this.log('处理视频切换...', 'info');
    
    // 保存当前状态
    const oldUPID = this.currentUPID;
    const oldVideoId = this.currentVideoId;
    
    // 获取新的视频ID
    const newVideoId = this.extractVideoId(window.location.href);
    this.currentVideoId = newVideoId;
    
    this.log(`视频切换: ${oldVideoId} -> ${newVideoId}`, 'info');
    
    // 获取新视频的UP主信息
    this.loadUPInfo().then(() => {
      // 保持全局状态不变，只需要更新UP主信息
      if (this.isInverted) {
        this.applyInversion();
      }
      
      // 更新按钮样式
      this.updateButtonStyle();
    }).catch((error) => {
      this.log(`处理视频切换时出错: ${error}`, 'error');
    });
  }

  extractVideoId(url) {
    // 提取BV号或AV号
    const bvMatch = url.match(/BV[\w]+/);
    if (bvMatch) return bvMatch[0];
    
    const avMatch = url.match(/av(\d+)/);
    if (avMatch) return `av${avMatch[1]}`;
    
    // 如果没有视频ID，返回完整URL用于比较
    return url;
  }

  async loadState() {
    try {
      const result = await chrome.storage.local.get(['inverted']);
      this.isInverted = result.inverted || false;
      
      // 获取当前视频ID
      this.currentVideoId = this.extractVideoId(window.location.href);
      
      // 获取UP主信息
      await this.loadUPInfo();
      
      this.log(`初始化：使用存储状态 = ${this.isInverted}`, 'info');
      
      if (this.isInverted) {
        this.applyInversion();
      }
    } catch (error) {
      this.log(`无法加载存储状态: ${error}`, 'error');
      this.isInverted = false;
      this.currentVideoId = null;
    }
  }

  async loadUPInfo() {
    try {
      // 获取UP主信息（简化版，不需要复杂的UP主逻辑）
      const upInfo = await this.extractUPInfo();
      if (upInfo) {
        this.currentUPID = upInfo.uid;
        this.log(`获取到UP主信息: ${upInfo.name} (${this.currentUPID})`, 'info');
      } else {
        this.currentUPID = null;
        this.log('未找到UP主信息', 'info');
      }
    } catch (error) {
      this.log(`获取UP主信息失败: ${error}`, 'error');
      this.currentUPID = null;
    }
  }

  async extractUPInfo() {
    // 方法1: 从Bilibili的全局数据对象获取（最可靠的方法）
    this.log('检查全局数据结构...', 'info');
    
    if (window.__UNIVERSAL_DATA_FOR_SCIENCE__) {
      this.log('找到 __UNIVERSAL_DATA_FOR_SCIENCE__', 'info');
      this.log('数据结构: ' + JSON.stringify(Object.keys(window.__UNIVERSAL_DATA_FOR_SCIENCE__)), 'info');
      
      const defaultData = window.__UNIVERSAL_DATA_FOR_SCIENCE__['__default__'];
      if (defaultData) {
        this.log('找到 __default__ 数据', 'info');
        this.log('默认数据结构: ' + JSON.stringify(Object.keys(defaultData)), 'info');
        
        if (defaultData.video_info?.up_info) {
          const upInfo = defaultData.video_info.up_info;
          this.log('找到 video_info.up_info: ' + JSON.stringify(upInfo), 'info');
          
          if (upInfo.mid) {
            const uid = upInfo.mid;
            const name = upInfo.name || `UP主${uid}`;
            this.log(`从全局数据找到UP主: ${name} (${uid})`, 'info');
            return { uid, name };
          }
        } else {
          this.log('未找到 video_info.up_info', 'info');
          this.log('video_info 完整结构: ' + JSON.stringify(defaultData.video_info), 'info');
        }
      }
    } else {
      this.log('未找到 __UNIVERSAL_DATA_FOR_SCIENCE__', 'info');
    }

    // 方法2: 从其他可能的全局变量获取
    if (window.initialState?.videoInfo?.upInfo) {
      const upInfo = window.initialState.videoInfo.upInfo;
      if (upInfo.mid) {
        const uid = upInfo.mid;
        const name = upInfo.name || `UP主${uid}`;
        this.log(`从initialState找到UP主: ${name} (${uid})`, 'info');
        return { uid, name };
      }
    }

    // 方法3: 优先在视频播放区域附近查找UP主信息（最可靠）
    const videoAreaSelectors = [
      '.bpx-player-container .up-name',     // 播放器容器内的UP主名称
      '.bpx-player-container .username',    // 播放器容器内的用户名
      '.video-info .up-name',               // 视频信息区域的UP主名称
      '.video-info .username',              // 视频信息区域的用户名
      '.main-content .up-name',             // 主内容区域的UP主名称
      '.main-content .username',            // 主内容区域的用户名
      '.video-detail .up-name',             // 视频详情区域的UP主名称
      '.video-detail .username',            // 视频详情区域的用户名
      '.section-title + .username',         // 章节标题后的用户名
      '.video-title + .up-name'             // 视频标题后的UP主名称
    ];

    for (const selector of videoAreaSelectors) {
      const elements = document.querySelectorAll(selector);
      this.log(`在视频区域查找 ${selector}: 找到 ${elements.length} 个`, 'info');
      
      for (let i = 0; i < elements.length; i++) {
        const element = elements[i];
        const text = element.textContent?.trim() || '';
        
        // 查找附近的上级容器中的space链接
        let parent = element.parentElement;
        while (parent && parent !== document.body) {
          const spaceLinks = parent.querySelectorAll('a[href*="space.bilibili.com"]');
          for (const link of spaceLinks) {
            const href = link.href;
            const linkText = link.textContent?.trim() || '';
            
            this.log(`在视频区域找到链接: ${href}, text: ${linkText}`, 'info');
            
            const spaceMatch = href.match(/\/space\/(\d+)/) || href.match(/space\.bilibili\.com\/(\d+)/);
            if (spaceMatch) {
              const uid = spaceMatch[1];
              const name = text || linkText || `UP主${uid}`;
              
              // 过滤掉用户自己账号的链接（通常是596049或其他明显的用户ID）
              if (!this.isLikelyUserAccount(uid, text, linkText)) {
                this.log(`从视频区域确定UP主: ${name} (${uid})`, 'info');
                return { uid, name };
              } else {
                this.log(`跳过可能的用户账号: ${name} (${uid})`, 'info');
              }
            }
          }
          parent = parent.parentElement;
        }
      }
    }

    // 方法4: 查找与视频信息相关的特定区域
    const videoSpecificAreas = [
      '.video-card',                        // 视频卡片
      '.video-item',                        // 视频项目
      '.section-card',                      // 章节卡片
      '.detail-content',                    // 详细内容
      '.video-card-container',              // 视频卡片容器
      '.bpx-player-container'               // 播放器容器
    ];

    for (const areaSelector of videoSpecificAreas) {
      const areas = document.querySelectorAll(areaSelector);
      this.log(`在视频区域 ${areaSelector} 查找UP主信息: ${areas.length} 个区域`, 'info');
      
      for (const area of areas) {
        // 在每个区域中查找UP主相关元素
        const upElements = area.querySelectorAll('a[href*="space.bilibili.com"], .up-name, .username');
        this.log(`在区域 ${areaSelector} 中找到 ${upElements.length} 个UP主相关元素`, 'info');
        
        for (const upElem of upElements) {
          const href = upElem.href || upElem.getAttribute('href') || upElem.textContent?.trim();
          if (href) {
            const spaceMatch = href.match(/\/space\/(\d+)/) || href.match(/space\.bilibili\.com\/(\d+)/);
            if (spaceMatch) {
              const uid = spaceMatch[1];
              const name = upElem.textContent?.trim() || `UP主${uid}`;
              
              // 过滤掉用户自己账号的链接
              if (!this.isLikelyUserAccount(uid, name, name)) {
                this.log(`从视频区域 ${areaSelector} 确定UP主: ${name} (${uid})`, 'info');
                return { uid, name };
              } else {
                this.log(`跳过可能的用户账号: ${name} (${uid})`, 'info');
              }
            }
          }
        }
      }
    }

    // 方法5: 搜索页面上所有可能的UP主链接，但要有选择性地过滤
    const allLinks = document.querySelectorAll('a[href]');
    const candidates = []; // 收集所有候选链接
    
    for (const link of allLinks) {
      const href = link.href || link.getAttribute('href');
      if (href) {
        const spaceMatch = href.match(/\/space\/(\d+)/) || href.match(/space\.bilibili\.com\/(\d+)/);
        if (spaceMatch) {
          const uid = spaceMatch[1];
          const name = link.textContent?.trim() || `UP主${uid}`;
          
          // 只有不是明显用户账号的才加入候选
          if (!this.isLikelyUserAccount(uid, name, name)) {
            candidates.push({ uid, name, link, text: name });
          }
        }
      }
    }
    
    // 如果有候选者，选择最可能的一个
    if (candidates.length > 0) {
      // 优先选择那些在视频相关区域的链接
      const videoRelatedCandidates = candidates.filter(candidate => {
        const linkElement = candidate.link;
        // 检查链接是否在视频相关容器中
        const closestVideoArea = linkElement.closest('.video-card, .video-item, .bpx-player-container, .main-content, .video-detail');
        return closestVideoArea !== null;
      });
      
      if (videoRelatedCandidates.length > 0) {
        const bestCandidate = videoRelatedCandidates[0];
        this.log(`从所有候选链接中选择: ${bestCandidate.name} (${bestCandidate.uid})`, 'info');
        return { uid: bestCandidate.uid, name: bestCandidate.name };
      } else {
        // 如果没有视频相关的候选者，选择第一个（通常这个就是正确的）
        const firstCandidate = candidates[0];
        this.log(`选择第一个候选者: ${firstCandidate.name} (${firstCandidate.uid})`, 'info');
        return { uid: firstCandidate.uid, name: firstCandidate.name };
      }
    }

    // 方法6: 从页面meta标签或其他元素获取UP主信息
    const metaAuthor = document.querySelector('meta[name="author"], meta[property="og:video:tag"]');
    if (metaAuthor) {
      const author = metaAuthor.getAttribute('content') || metaAuthor.getAttribute('name');
      if (author) {
        this.log(`从meta标签获取到作者信息: ${author}`, 'info');
        
        // 尝试用作者名匹配页面上的UP主链接
        const nameElements = document.querySelectorAll('.up-name, .username, [data-v-5f1f09f0], a[href*="/space/"]');
        for (const elem of nameElements) {
          const elemName = elem.textContent?.trim();
          if (elemName && elemName.includes(author.replace(/at.*/, '').trim())) {
            const href = elem.href || elem.getAttribute('href');
            const spaceMatch = href.match(/\/space\/(\d+)/) || href.match(/space\.bilibili\.com\/(\d+)/);
            if (spaceMatch) {
              const uid = spaceMatch[1];
              this.log(`通过meta作者匹配找到UP主: ${author} (${uid})`, 'info');
              return { uid, name: author };
            }
          }
        }
      }
    }

    // 方法7: 从data属性获取
    const videoElements = document.querySelectorAll('video, .bpx-player-container, [data-video], [data-up-id], [data-mid]');
    for (const element of videoElements) {
      const dataUpId = element.getAttribute('data-up-id') || element.getAttribute('data-mid');
      if (dataUpId) {
        this.log(`从data属性找到UP主ID: ${dataUpId}`, 'info');
        return { uid: dataUpId, name: `UP主${dataUpId}` };
      }
    }

    this.log('未找到UP主信息', 'info');
    return null;
  }

  isLikelyUserAccount(uid, text1 = '', text2 = '') {
    // 检查是否为用户自己账号的特征
    const userIdPatterns = ['596049', '123456', '1']; // 常见的用户ID模式
    
    // 如果是常见的用户ID
    if (userIdPatterns.includes(uid)) {
      return true;
    }
    
    // 如果文本包含用户相关的关键词
    const userKeywords = ['我', 'me', 'my', 'personal', 'my profile', '个人中心'];
    const allText = (text1 + ' ' + text2).toLowerCase();
    
    for (const keyword of userKeywords) {
      if (allText.includes(keyword)) {
        return true;
      }
    }
    
    // 如果文本包含"关注"或"粉丝"等词，通常不是UP主信息
    const upKeywords = ['关注', 'fans', 'following', '专栏', '视频', '作品'];
    const hasUpKeywords = upKeywords.some(keyword => allText.includes(keyword));
    
    // 如果有UP主关键词，返回false（说明不是用户账号）
    if (hasUpKeywords) {
      return false;
    }
    
    // 默认为UP主账号
    return false;
  }



  async saveState() {
    try {
      await chrome.storage.local.set({ inverted: this.isInverted });
    } catch (error) {
      // 静默处理错误
    }
  }

  applyInversion() {
    if (this.isInverted) {
      this.applyVideoInversion();
    } else {
      this.removeVideoInversion();
    }
  }

  applyVideoInversion() {
    const videos = document.querySelectorAll('video');
    
    videos.forEach((video) => {
      this.videoElements.add(video);
      
      // 使用更高的优先级强制设置样式
      const styleStr = 'invert(1) hue-rotate(180deg) !important';
      video.style.cssText += `; filter: ${styleStr};`;
    });
    
    // 监听新视频元素的添加
    this.observeVideoElements();
  }

  removeVideoInversion() {
    const videos = document.querySelectorAll('video');
    
    videos.forEach((video) => {
      this.videoElements.delete(video);
      
      // 强制清除样式
      video.style.filter = 'initial';
      video.style.outline = 'initial';
      video.style.cssText = video.style.cssText.replace(/filter:.*?(!important)?;?/gi, '').replace(/outline:.*?(!important)?;?/gi, '');
      
      // 如果cssText为空，设置为空字符串
      if (video.style.cssText.trim() === '' || video.style.cssText.endsWith(';')) {
        video.style.cssText = video.style.cssText.replace(/;$/, '');
      }
      
      video.classList.remove('bilibili-video-inverted');
    });
    
    // 停止观察新元素
    if (this.videoObserver) {
      this.videoObserver.disconnect();
    }
  }

  observeVideoElements() {
    if (this.videoObserver) {
      this.videoObserver.disconnect();
    }
    
    this.videoObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // 检查新添加的video元素
            const videos = node.querySelectorAll ? node.querySelectorAll('video') : [];
            
            videos.forEach((video) => {
              if (this.isInverted) {
                this.videoElements.add(video);
                const styleStr = 'invert(1) hue-rotate(180deg) !important';
                video.style.cssText += `; filter: ${styleStr};`;
              }
            });
            
            // 如果新添加的节点本身就是video
            if (node.tagName === 'VIDEO') {
              if (this.isInverted) {
                this.videoElements.add(node);
                const styleStr = 'invert(1) hue-rotate(180deg) !important';
                node.style.cssText += `; filter: ${styleStr};`;
              }
            }
          }
        });
      });
    });
    
    this.videoObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  createFloatingButton() {
    const button = document.createElement('div');
    button.id = 'bilibili-color-toggle';
    
    // 左键点击 - 切换状态
    button.addEventListener('click', (e) => {
      if (e.button === 0) { // 左键
        this.toggleInversion();
      }
    });

    document.body.appendChild(button);
    
    // 应用当前状态样式（包含图标）
    this.updateButtonStyle();
    this.log('浮动按钮已创建');
  }




  
  updateButtonStyle() {
    const button = document.getElementById('bilibili-color-toggle');
    if (button) {
      // 更新图标和标题
      button.innerHTML = this.isInverted ? '🌙' : '☀️';
      button.title = this.isInverted ? '点击关闭视频颜色反转' : '点击开启视频颜色反转';
      
      // 更新CSS类来控制背景色
      button.classList.remove('normal', 'inverted');
      button.classList.add(this.isInverted ? 'inverted' : 'normal');
    }
  }

  toggleInversion() {
    this.isInverted = !this.isInverted;
    this.log(`切换颜色反转状态: ${this.isInverted}`, 'info');
    
    // 完全清除现有样式
    this.clearAllStyles();
    
    // 应用新状态
    this.applyInversion();
    
    // 保存全局状态
    this.saveState();
    
    // 更新按钮（简单的图标和类更新）
    this.updateButtonStyle();
  }

  clearAllStyles() {
    this.log('清除所有样式...');
    
    // 移除所有CSS样式文件
    const allStyles = document.querySelectorAll('style[id*="bilibili"]');
    allStyles.forEach(style => {
      style.remove();
    });
    
    // 清除所有video元素样式
    const videos = document.querySelectorAll('video');
    videos.forEach((video) => {
      // 重置样式
      video.style.filter = 'initial';
      video.style.outline = 'initial';
      video.style.animation = 'initial';
      video.style.transition = 'initial';
      
      // 清理cssText
      let cssText = video.style.cssText;
      cssText = cssText.replace(/filter:.*?(!important)?;?/gi, '');
      cssText = cssText.replace(/outline:.*?(!important)?;?/gi, '');
      cssText = cssText.replace(/animation:.*?(!important)?;?/gi, '');
      cssText = cssText.replace(/transition:.*?(!important)?;?/gi, '');
      cssText = cssText.replace(/;$/, ''); // 移除结尾分号
      cssText = cssText.replace(/;{2,}/g, ';'); // 移除多余分号
      
      video.style.cssText = cssText.trim();
      video.classList.remove('bilibili-video-inverted');
    });
    
    // 清除跟踪的视频元素
    this.videoElements.clear();
    
    this.log('所有样式已清除');
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'toggleInversion') {
        this.toggleInversion();
        sendResponse({ 
          success: true, 
          isInverted: this.isInverted,
          upInfo: this.currentUPID ? { uid: this.currentUPID } : null
        });
      } else if (request.action === 'getState') {
        sendResponse({ 
          isInverted: this.isInverted,
          upInfo: this.currentUPID ? { uid: this.currentUPID } : null
        });
      }
    });
    this.log('消息监听器已设置');
  }
}

// 检查document状态
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new BilibiliColorInverter();
  });
} else {
  new BilibiliColorInverter();
}
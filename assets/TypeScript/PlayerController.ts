import { _decorator, Component, Node, input, Input, EventKeyboard, KeyCode, RigidBody2D, Vec2, BoxCollider2D, CircleCollider2D, Collider2D, Contact2DType, IPhysics2DContact, Prefab, instantiate, Size, Vec3, director, find, SpriteFrame, Sprite, UITransform, Animation } from 'cc';
const { ccclass, property } = _decorator;
import { AudioManager, SoundType } from './AudioManager';

// 💡 新增：主角的三种形态枚举
export enum PlayerState {
    SOLID, // 固态（常规雪人，可拆卸、全控制）
    WATER, // 水态（滑行、无法跳跃、无视部分机关）
    GAS    // 气态（无法控制、垂直向上漂浮）
}

@ccclass('PlayerController')
export class PlayerController extends Component {

    private rb: RigidBody2D | null = null;
    private boxCollider: BoxCollider2D | null = null;
    private circleCollider: CircleCollider2D | null = null;
    private anim: Animation | null = null;

    private moveDir: number = 0;
    private lastFacingDir: number = 1;
    private currentAnimClip: string = ''; 

    // ======== 系统状态大管家 ========
    public isGameActive: boolean = true; 
    public isPaused: boolean = false;    

    // ======== 核心物理状态 ========
    public hasBody: boolean = true; 
    public hasBase: boolean = true; 
    private detachedBodyNode: Node | null = null;
    private detachedBaseNode: Node | null = null;
    // 💡 开放权限：让外部脚本能修改坐标锁
    public bodyLockX: number | null = null;
    public baseLockX: number | null = null;
    // 💡 开放权限：允许大炮等外部机关临时挂起零件的 X 轴锁死机制
    public bodyFlyCooldownOver: boolean = true;
    public baseFlyCooldownOver: boolean = true;

    // ======== 预制体绑定 (需在编辑器拖拽) ========
    @property(Prefab) public bodyPrefab: Prefab | null = null;
    @property(Prefab) public basePrefab: Prefab | null = null;
    @property(Node) public fakeBodyNode: Node | null = null;
    @property(Node) public fakeBaseNode: Node | null = null;

    // ======== 美术蒙皮 ========
    @property(SpriteFrame) public skinHead: SpriteFrame | null = null;       
    @property(SpriteFrame) public skinTwo: SpriteFrame | null = null;        
    @property(SpriteFrame) public skinThree: SpriteFrame | null = null;      

    // ======== 💡 三态核心变量与水态专属蒙皮槽位 ========
    public currentState: PlayerState = PlayerState.SOLID;

    // 独立零件当前的状态（用于大炮或合成时的状态判断）
    public bodyPartState: PlayerState = PlayerState.SOLID;
    public basePartState: PlayerState = PlayerState.SOLID;

    // ======== 💡 液态专属蒙皮槽位 ========
    @property(SpriteFrame) public skinWaterThree: SpriteFrame | null = null; // 水态：三段完全体
    @property(SpriteFrame) public skinWaterTwo: SpriteFrame | null = null;   // 水态：头+身
    @property(SpriteFrame) public skinWaterHead: SpriteFrame | null = null;  // 水态：单独头
    @property(SpriteFrame) public skinWaterBody: SpriteFrame | null = null;  // 水态：单独身体零件
    @property(SpriteFrame) public skinWaterBase: SpriteFrame | null = null;  // 水态：单独基座零件
    
    // ======== 💡 气态专属蒙皮槽位 ========
    @property(SpriteFrame) public skinGasThree: SpriteFrame | null = null; // 气态：三段完全体
    @property(SpriteFrame) public skinGasTwo: SpriteFrame | null = null;   // 气态：头+身
    @property(SpriteFrame) public skinGasHead: SpriteFrame | null = null;  // 气态：单独头
    @property(SpriteFrame) public skinGasBody: SpriteFrame | null = null;  // 气态：单独身体零件
    @property(SpriteFrame) public skinGasBase: SpriteFrame | null = null;  // 气态：单独基座零件

    // 💡 新增：供气态/水态零件重新冻结为固态时使用的美术贴图
    @property(SpriteFrame) public skinSolidBody: SpriteFrame | null = null; // 固态：单独身体零件
    @property(SpriteFrame) public skinSolidBase: SpriteFrame | null = null; // 固态：单独基座零件

    // ======== 数值设定 ========
    @property public moveSpeed: number = 5;
    @property public jumpForceHead: number = 15;     
    @property public jumpForceTwo: number = 35;      
    @property public jumpForceThree: number = 60; 
    @property public throwForceX: number = 25; 
    @property public detachUpForce: number = 15;

    // ======== 💡 手感优化数值设定 ========
    @property public coyoteDuration: number = 0.15;      
    @property public jumpBufferDuration: number = 0.2;  
    private coyoteTimer: number = 0;
    private jumpBufferTimer: number = 0;
    
    // 💡 真实物理触地计数器，彻底解决连跳 Bug
    private groundContacts: number = 0;

    public loseUI: Node | null = null;  
    public pauseUI: Node | null = null; 
    public btnLeft: Node | null = null;
    public btnRight: Node | null = null;
    public btnJump: Node | null = null;
    public btnDetach: Node | null = null;
    public btnAssemble: Node | null = null; 

    start() {
        this.loseUI = find("GameUI/LosePanel");
        this.pauseUI = find("GameUI/PausePanel");
        this.btnLeft = find("GameUI/BtnLeft");
        this.btnRight = find("GameUI/BtnRight");
        this.btnJump = find("GameUI/BtnJump");
        this.btnDetach = find("GameUI/BtnDetach");
        this.btnAssemble = find("GameUI/BtnAssemble");

        let btnPause = find("GameUI/BtnPause");
        if (btnPause) btnPause.on(Node.EventType.TOUCH_END, this.onBtnPauseClick, this);
        let btnResume = find("GameUI/PausePanel/BtnResume");
        if (btnResume) btnResume.on(Node.EventType.TOUCH_END, this.onBtnResumeClick, this);
        let btnRestartPause = find("GameUI/PausePanel/BtnRestart_Pause");
        if (btnRestartPause) btnRestartPause.on(Node.EventType.TOUCH_END, this.onBtnRestartClick, this);
        let btnRestartLose = find("GameUI/LosePanel/BtnRestart");
        if (btnRestartLose) btnRestartLose.on(Node.EventType.TOUCH_END, this.onBtnRestartClick, this);

        this.rb = this.getComponent(RigidBody2D);
        this.boxCollider = this.getComponent(BoxCollider2D);
        this.circleCollider = this.getComponent(CircleCollider2D);
        this.anim = this.getComponent(Animation); 
        
        if (this.rb) this.rb.enabledContactListener = true; 

        // 零摩擦设置
        if (this.boxCollider) this.boxCollider.friction = 0.0;
        if (this.circleCollider) this.circleCollider.friction = 0.0;

        // 💡 开启物理碰撞监听，用于判断是否真的落地
        if (this.boxCollider) {
            this.boxCollider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            this.boxCollider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }
        if (this.circleCollider) {
            this.circleCollider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            this.circleCollider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }

        this.updateColliderSize();

        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
        this.bindUIEvents();
    }

    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
    }

    // 💡 物理回调函数
    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        // 💡 防骗补丁：如果碰到的东西是个传感器（比如压板、终点胡萝卜），直接忽略，不要算作踩在地上！
        if (otherCollider.sensor) return;
        
        // 当碰到其他具有物理特性的实体时，计数器+1
        this.groundContacts++;
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (otherCollider.sensor) return;

        // 当离开实体表面时，计数器-1
        this.groundContacts--;
        if(this.groundContacts < 0) this.groundContacts = 0; // 保底防止负数
    }

    bindUIEvents() {
        // 在 bindUIEvents 中，把 btnLeft 和 btnRight 替换为以下代码：
        if (this.btnLeft) {
            // 去掉了 if(this.isGameActive) 的限制，随时记录意图
            this.btnLeft.on(Node.EventType.TOUCH_START, () => { if(!this.isPaused) this.moveDir = -1; }, this);
            this.btnLeft.on(Node.EventType.TOUCH_END, () => { if(this.moveDir === -1) this.moveDir = 0; }, this);
            this.btnLeft.on(Node.EventType.TOUCH_CANCEL, () => { if(this.moveDir === -1) this.moveDir = 0; }, this); 
        }
        if (this.btnRight) {
            this.btnRight.on(Node.EventType.TOUCH_START, () => { if(!this.isPaused) this.moveDir = 1; }, this);
            this.btnRight.on(Node.EventType.TOUCH_END, () => { if(this.moveDir === 1) this.moveDir = 0; }, this);
            this.btnRight.on(Node.EventType.TOUCH_CANCEL, () => { if(this.moveDir === 1) this.moveDir = 0; }, this);
        }
        if (this.btnJump) {
            this.btnJump.on(Node.EventType.TOUCH_START, () => { if(this.isGameActive && !this.isPaused) this.jump(); }, this);
        }
        if (this.btnDetach) {
            this.btnDetach.on(Node.EventType.TOUCH_START, () => { if(this.isGameActive && !this.isPaused) this.detachPart(); }, this);
        }
        if (this.btnAssemble) {
            this.btnAssemble.on(Node.EventType.TOUCH_START, () => { if(this.isGameActive && !this.isPaused) this.assemblePart(); }, this);
        }
    }

    onKeyDown(event: EventKeyboard) {
        // ❌ 删除这行：if (!this.isGameActive || this.isPaused) return; 
        switch(event.keyCode) {
            case KeyCode.KEY_A: this.moveDir = -1; break;
            case KeyCode.KEY_D: this.moveDir = 1; break;
            case KeyCode.KEY_W: 
            case KeyCode.SPACE: this.jump(); break;
            case KeyCode.KEY_J: this.detachPart(); break; 
            case KeyCode.KEY_K: this.assemblePart(); break; 
            case KeyCode.ESCAPE: this.onBtnPauseClick(); break; 
        }
    }

    onKeyUp(event: EventKeyboard) {
        // ❌ 删除这行：if (!this.isGameActive || this.isPaused) return;
        switch(event.keyCode) {
            case KeyCode.KEY_A: if (this.moveDir === -1) this.moveDir = 0; break;
            case KeyCode.KEY_D: if (this.moveDir === 1) this.moveDir = 0; break;
        }
    }

    //💡 核心接口：改变主角的状态形态
    public changeState(newState: PlayerState) {
        if (this.currentState === newState) return;
        
        console.log(`🔄 主角形态切换: ${PlayerState[this.currentState]} -> ${PlayerState[newState]}`);
        this.currentState = newState;

        let sprite = this.getComponent(Sprite);
        // 💡 新增：获取 UITransform 组件
        let uiTrans = this.getComponent(UITransform); 

        switch (newState) {
            case PlayerState.SOLID:
                if(AudioManager.instance) AudioManager.instance.stopLoop(SoundType.GAS_LOOP);
                if (this.rb) this.rb.gravityScale = 1.0;
                if (this.boxCollider) this.boxCollider.enabled = true;
                // 固态的 UITransform 和碰撞体已经在 updateColliderSize 里写得很完美了，直接调用即可
                this.updateColliderSize();
                this.currentAnimClip = ''; // 重置动画状态，确保切换回来时重新播放
                if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.CHANGE_SOLID);
                break;

            case PlayerState.WATER:
                if(AudioManager.instance) AudioManager.instance.stopLoop(SoundType.GAS_LOOP);
                if (this.anim) this.anim.stop(); 
                if (this.rb) this.rb.gravityScale = 1.0;
                
                // 💡 直接调用动态适配函数！
                this.updateWaterColliderSize();
                if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.CHANGE_WATER);
                break;

            case PlayerState.GAS:
                if (this.anim) this.anim.stop();
                this.moveDir = 0;
                if (this.rb) {
                    this.rb.gravityScale = -0.3; 
                    this.rb.linearVelocity = new Vec2(0, this.rb.linearVelocity.y);
                }
                
                // 💡 视觉与碰撞体直接交给动态适配函数处理！
                this.updateGasColliderSize();
                if(AudioManager.instance) {
                    AudioManager.instance.playSFX(SoundType.CHANGE_GAS);
                    AudioManager.instance.playLoop(SoundType.GAS_LOOP); // 开启气态背景嗡嗡声
                }
                break;
        }

        if (this.rb) this.rb.wakeUp();
    }

    /**
     * 💡 供温度机关调用：改变场上独立零件的形态
     */
    public changePartState(partNode: Node, newState: PlayerState) {
        let isBody = partNode.name.includes('Body');
        if (isBody) this.bodyPartState = newState;
        else this.basePartState = newState;

        let sprite = partNode.getComponent(Sprite);
        let uiTrans = partNode.getComponent(UITransform);
        let rb = partNode.getComponent(RigidBody2D);
        let col = partNode.getComponent(Collider2D);

        if (newState === PlayerState.WATER) {
            // 💡 修复 1：从气态变水时，必须强制将重力恢复为正数，否则会继续飘在天上！
            if (rb) rb.gravityScale = 1.0; 

            if (sprite) sprite.spriteFrame = isBody ? this.skinWaterBody : this.skinWaterBase;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(50, 15)); // 用户自调
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5));
            }
            // 零件化水，碰撞体变扁
            if (col && col instanceof BoxCollider2D) {
                col.size = new Size(40, 10);
                col.offset = new Vec2(0, -5);
                col.apply();
            }

        } else if (newState === PlayerState.GAS) {
            if (sprite) sprite.spriteFrame = isBody ? this.skinGasBody : this.skinGasBase;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(40, 40)); 
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5));
            }
            if (rb) {
                // 变气态，受到负向重力向上飘
                rb.gravityScale = -0.3; 
                rb.linearVelocity = new Vec2(0, rb.linearVelocity.y);
            }
            if (col && col instanceof BoxCollider2D) {
                col.size = new Size(20, 20);
                col.offset = new Vec2(0, 0);
                col.apply();
            }

        } else if (newState === PlayerState.SOLID) {
            // 💡 修复 2：补全固态分支！被强冷源冻结时，全面恢复物理属性和初始外观
            if (rb) rb.gravityScale = 1.0; // 恢复正常下落重力
            
            if (sprite) sprite.spriteFrame = isBody ? this.skinSolidBody : this.skinSolidBase;
            if (uiTrans) {
                // 👈 请根据美术给的原始固态零件素材，在此微调恢复后的宽高
                uiTrans.setContentSize(isBody ? new Size(94, 38) : new Size(67, 46)); 
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5));
            }
            if (col && col instanceof BoxCollider2D) {
                // 👈 请在此微调恢复后的固态物理碰撞盒大小
                col.size = isBody ? new Size(48, 32) : new Size(67, 46);
                col.offset = new Vec2(0, 0);
                col.apply();
            }
        }
    }

    public setControlEnable(enable: boolean) {
        this.isGameActive = enable;
        if (!enable) {
            // ❌ 删除这行：this.moveDir = 0; （保留玩家长按的意图）
            
            // 仅在此时清除一次 X 轴物理速度，确保不会带着旧速度飞进大炮
            if (this.rb) this.rb.linearVelocity = new Vec2(0, this.rb.linearVelocity.y);
        }
    }

    public triggerLose() {
        if (!this.isGameActive) return;
        this.setControlEnable(false);
        if (this.loseUI) this.loseUI.active = true;
    }

    public onBtnPauseClick() {
        if (!this.isGameActive || this.isPaused) return;
        this.isPaused = true;
        if (this.pauseUI) this.pauseUI.active = true;
        director.pause(); 
    }

    public onBtnResumeClick() {
        this.isPaused = false;
        if (this.pauseUI) this.pauseUI.active = false;
        director.resume(); 
    }

    public onBtnRestartClick() {
        director.resume(); 
        let currentSceneName = director.getScene().name; 
        director.loadScene(currentSceneName); 
    }

    private performJump() {
        if (!this.rb) return;
        let currentVelocity = this.rb.linearVelocity;
        this.rb.linearVelocity = new Vec2(currentVelocity.x, 0); 
        
        let appliedForce = this.jumpForceHead;
        
        // 💡 植入不同形态的跳跃音效
        if (this.hasBody && this.hasBase) {
            appliedForce = this.jumpForceThree; 
            if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.JUMP_THREE); // 三段体跳
        } else if (this.hasBody && !this.hasBase) {
            appliedForce = this.jumpForceTwo;   
            if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.JUMP_TWO);   // 两段体跳
        } else {
            // 单独头的跳跃
            if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.JUMP_HEAD);  // 独头跳
        }

        this.rb.applyLinearImpulseToCenter(new Vec2(0, appliedForce), true);
        
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
    }

    jump() {
        // 💡 拦截：只有固态（常规雪人）允许执行跳跃
        if (this.currentState !== PlayerState.SOLID) return;
        if (!this.isGameActive || this.isPaused) return;
        if (this.isPaused) return; // 暂停时完全屏蔽
        
        // 💡 核心：永远记录玩家想跳跃的意图（预输入缓冲）
        this.jumpBufferTimer = this.jumpBufferDuration;

        // 只有当前控制权在手，且处于土狼时间内，才立刻执行物理跳跃
        if (this.isGameActive && this.coyoteTimer > 0) {
            this.performJump();
        }
    }

    updateColliderSize() {
        if (!this.boxCollider || !this.circleCollider) return;

        let sprite = this.getComponent(Sprite);
        let uiTrans = this.getComponent(UITransform);

        this.boxCollider.friction = 0.0;
        this.circleCollider.friction = 0.0;

        // 💡 结合锚点偏移（-41, -16）修正后的最终完美物理数值
        if (this.hasBody && this.hasBase) {
            // 三段体：减去 41 的偏移纠正
            this.boxCollider.size = new Size(48, 67); this.boxCollider.offset = new Vec2(0, -16);
            this.circleCollider.radius = 32; this.circleCollider.offset = new Vec2(0, -67); 
            if (sprite && this.skinThree) sprite.spriteFrame = this.skinThree;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(94, 117));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.85)); 
            }
        } else if (this.hasBody && !this.hasBase) {
            // 两段体
            this.boxCollider.size = new Size(48, 60); this.boxCollider.offset = new Vec2(0, -13);
            this.circleCollider.radius = 27; this.circleCollider.offset = new Vec2(0, -22); 
            if (sprite && this.skinTwo) sprite.spriteFrame = this.skinTwo;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(94, 67));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.739)); 
            }
        } else {
            // 仅头部（锚点在中间，无需额外偏移修正）
            this.boxCollider.size = new Size(30, 30); this.boxCollider.offset = new Vec2(0, 0);
            this.circleCollider.radius = 17.5; this.circleCollider.offset = new Vec2(0, 0); 
            if (sprite && this.skinHead) sprite.spriteFrame = this.skinHead;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(39, 35));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5));
            }
        }

        this.boxCollider.apply(); 
        this.circleCollider.apply();
        if (this.rb) this.rb.wakeUp();
    }

    /**
     * 💡 专门负责水状态下，不同部件组合的贴图与碰撞体动态适配
     */
    public updateWaterColliderSize() {
        if (!this.boxCollider || !this.circleCollider) return;

        let sprite = this.getComponent(Sprite);
        let uiTrans = this.getComponent(UITransform);

        this.boxCollider.enabled = false;
        this.circleCollider.enabled = true;
        this.circleCollider.friction = 0.0;

        if (this.hasBody && this.hasBase) {
            // 三段体化水
            if (sprite && this.skinWaterThree) sprite.spriteFrame = this.skinWaterThree;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(102, 18)); 
                uiTrans.setAnchorPoint(new Vec2(0.5, 3.25)); // 需根据实际素材微调
            }
            this.circleCollider.radius = 8;
            this.circleCollider.offset = new Vec2(0, -49.5); 
        } else if (this.hasBody && !this.hasBase) {
            // 两段体化水
            if (sprite && this.skinWaterTwo) sprite.spriteFrame = this.skinWaterTwo;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(68, 12)); 
                uiTrans.setAnchorPoint(new Vec2(0.5, 2.0)); // 需根据实际素材微调
            }
            this.circleCollider.radius = 7;
            this.circleCollider.offset = new Vec2(0, -25); 
        } else {
            // 单独头部化水 (💡 彻底解决掉下虚空的 Bug)
            if (sprite && this.skinWaterHead) sprite.spriteFrame = this.skinWaterHead;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(34, 6));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5)); 
            }
            this.circleCollider.radius = 6;
            // 头部本来就贴地，偏移量设为接近 0，绝不会再穿透地板！
            this.circleCollider.offset = new Vec2(0, -5); 
        }
        
        this.circleCollider.apply();
    }

    /**
     * 💡 专门负责气状态下，不同部件组合的贴图与视觉尺寸动态适配
     */
    public updateGasColliderSize() {
        if (!this.boxCollider || !this.circleCollider) return;

        let sprite = this.getComponent(Sprite);
        let uiTrans = this.getComponent(UITransform);

        this.boxCollider.enabled = false;
        this.circleCollider.enabled = true;
        this.circleCollider.friction = 0.0;

        if (this.hasBody && this.hasBase) {
            // 三段体化气
            if (sprite && this.skinGasThree) sprite.spriteFrame = this.skinGasThree;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(80, 80)); // 👈 请根据美术素材在此调整三段气体的宽高
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5)); 
            }
        } else if (this.hasBody && !this.hasBase) {
            // 两段体化气
            if (sprite && this.skinGasTwo) sprite.spriteFrame = this.skinGasTwo;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(60, 60)); // 👈 请根据美术素材在此调整两段气体的宽高
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5)); 
            }
        } else {
            // 单独头部化气
            if (sprite && this.skinGasHead) sprite.spriteFrame = this.skinGasHead;
            if (uiTrans) {
                uiTrans.setContentSize(new Size(40, 40)); // 👈 请根据美术素材在此调整单独头气体的宽高
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5)); 
            }
        }
        
        // 物理偏移：无论多大的气体，中心受击范围统一为一个小圆
        this.circleCollider.radius = 15;
        this.circleCollider.offset = new Vec2(0, 0);
        this.circleCollider.apply();
    }

    detachPart() {
        // 💡 拦截：只有固态允许拆卸
        if (this.currentState !== PlayerState.SOLID) return;
        if (!this.isGameActive || this.isPaused) return;

        if (this.hasBase) {
            this.hasBase = false;
            
            // 🚨 核心修复：清除残留记忆，强制将基座的状态记录重置为固态！
            this.basePartState = PlayerState.SOLID; 
            
            if(this.fakeBaseNode) this.fakeBaseNode.active = false;
            this.updateColliderSize(); 
            this.baseFlyCooldownOver = false;
            setTimeout(() => { 
                this.baseFlyCooldownOver = true; 
                if (this.detachedBaseNode) this.baseLockX = this.detachedBaseNode.position.x;
            }, 500);

            if(this.basePrefab && this.node.parent) {
                this.detachedBaseNode = instantiate(this.basePrefab);
                this.node.parent.addChild(this.detachedBaseNode);
                this.detachedBaseNode.setPosition(this.node.position.x, this.node.position.y - 100, 0); 
                let baseRb = this.detachedBaseNode.getComponent(RigidBody2D);
                if (baseRb) baseRb.applyLinearImpulseToCenter(new Vec2(this.lastFacingDir * this.throwForceX, 0), true);

                if (this.rb) {
                    this.rb.linearVelocity = new Vec2(this.rb.linearVelocity.x, 0);
                    this.rb.applyLinearImpulseToCenter(new Vec2(0, this.detachUpForce), true);
                }
            }
            if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.DETACH_BASE); // 拆基座
        } else if (this.hasBody) {
            this.hasBody = false;

            // 🚨 核心修复：清除残留记忆，强制将身体的状态记录重置为固态！
            this.bodyPartState = PlayerState.SOLID;
            
            if(this.fakeBodyNode) this.fakeBodyNode.active = false;
            this.updateColliderSize(); 
            this.bodyFlyCooldownOver = false;
            setTimeout(() => { 
                this.bodyFlyCooldownOver = true; 
                if (this.detachedBodyNode) this.bodyLockX = this.detachedBodyNode.position.x;
            }, 500);

            if(this.bodyPrefab && this.node.parent) {
                this.detachedBodyNode = instantiate(this.bodyPrefab);
                this.node.parent.addChild(this.detachedBodyNode);
                this.detachedBodyNode.setPosition(this.node.position.x, this.node.position.y - 45, 0); 
                let bodyRb = this.detachedBodyNode.getComponent(RigidBody2D);
                if (bodyRb) bodyRb.applyLinearImpulseToCenter(new Vec2(this.lastFacingDir * this.throwForceX, 0), true);

                if (this.rb) {
                    this.rb.linearVelocity = new Vec2(this.rb.linearVelocity.x, 0);
                    this.rb.applyLinearImpulseToCenter(new Vec2(0, this.detachUpForce), true);
                }
            }
            if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.DETACH_BODY); // 拆身体
        }
    }

    assemblePart() {
        // 放宽限制：固态和水态都允许合成！(气态依然禁止)
        if (this.currentState === PlayerState.GAS) return;
        if (!this.isGameActive || this.isPaused) return;

        const PICKUP_RANGE = 150;

        // 💡 1. 身体合成逻辑
        if (!this.hasBody && this.detachedBodyNode && this.detachedBodyNode.isValid) {
            // 🚨 核心修复：主控状态必须和零件状态完全一致，才能发生合成！
            if (this.currentState === this.bodyPartState) {
                let dist = Vec3.distance(this.node.position, this.detachedBodyNode.position);
                if (dist <= PICKUP_RANGE) {
                    let targetPos = this.detachedBodyNode.position;
                    this.node.setPosition(targetPos.x, targetPos.y + 45, this.node.position.z);
                    if (this.rb) this.rb.linearVelocity = new Vec2(0, 0);
                    this.detachedBodyNode.destroy();
                    this.detachedBodyNode = null;
                    this.bodyLockX = null; 
                    if (this.fakeBodyNode) this.fakeBodyNode.active = true;
                    this.hasBody = true;
                    
                    // 💡 植入合并身体的音效
                    if (this.currentState === PlayerState.SOLID) {
                        this.updateColliderSize();
                        if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.ASSEMBLE_BODY);
                    } else if (this.currentState === PlayerState.WATER) {
                        this.updateWaterColliderSize();
                        if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.WATER_ASSEMBLE);
                    }
                    return; 
                }
            }
        }

        // 💡 2. 基座合成逻辑
        if (this.hasBody && !this.hasBase && this.detachedBaseNode && this.detachedBaseNode.isValid) {
            // 🚨 核心修复：主控状态必须和零件状态完全一致，才能发生合成！
            if (this.currentState === this.basePartState) {
                let dist = Vec3.distance(this.node.position, this.detachedBaseNode.position);
                if (dist <= PICKUP_RANGE) {
                    let targetPos = this.detachedBaseNode.position;
                    this.node.setPosition(targetPos.x, targetPos.y + 100, this.node.position.z);
                    if (this.rb) this.rb.linearVelocity = new Vec2(0, 0);
                    this.detachedBaseNode.destroy();
                    this.detachedBaseNode = null;
                    this.baseLockX = null; 
                    if (this.fakeBaseNode) this.fakeBaseNode.active = true;
                    this.hasBase = true;
                    
                    // 💡 植入合并基座的音效
                    if (this.currentState === PlayerState.SOLID) {
                        this.updateColliderSize();
                        if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.ASSEMBLE_BASE);
                    } else if (this.currentState === PlayerState.WATER) {
                        this.updateWaterColliderSize();
                        if (AudioManager.instance) AudioManager.instance.playSFX(SoundType.WATER_ASSEMBLE);
                    }
                    return;
                }
            }
        }
    }

    update(deltaTime: number) {
        if (this.isGameActive) {
            let pos = this.node.position;
            if (pos.y < -1000 || pos.y > 2000 || pos.x < -3000 || pos.x > 3000) {
                this.triggerLose();
                return;
            }
        }

        if (this.moveDir !== 0) {
            this.lastFacingDir = this.moveDir;
        }

        if (this.rb && this.isGameActive && !this.isPaused) {
            let velocity = this.rb.linearVelocity;

            // 💡 关键修复：把地面检测提前到赋速之前！
            let isGrounded = (this.groundContacts > 0) && (Math.abs(velocity.y) < 1.5); 

            // 核心改动：根据不同状态实施不同的移动物理
            if (this.currentState === PlayerState.GAS) {
                this.rb.linearVelocity = new Vec2(0, velocity.y);
            } else {
                // 固态与水态
                if (this.moveDir !== 0) {
                    // 玩家按了方向键，听玩家的（空中也可以微调方向）
                    this.rb.linearVelocity = new Vec2(this.moveDir * this.moveSpeed, velocity.y);
                } else {
                    // 💡 玩家没按方向键时的智能处理
                    if (isGrounded) {
                        // 在地面上：立刻刹车
                        this.rb.linearVelocity = new Vec2(0, velocity.y);
                    } else {
                        // 在空中（如被大炮轰飞）：绝不刹车，保留当前的物理惯性！
                        this.rb.linearVelocity = new Vec2(velocity.x, velocity.y); 
                    }
                }
            }

            // ==========================================
            // 💡 植入：智能脚步声/水流滑行声判定
            // ==========================================
            if (this.moveDir !== 0 && isGrounded) {
                if (this.currentState === PlayerState.SOLID) {
                    if(AudioManager.instance) {
                        AudioManager.instance.playLoop(SoundType.MOVE_SOLID);
                        AudioManager.instance.stopLoop(SoundType.MOVE_WATER);
                    }
                } else if (this.currentState === PlayerState.WATER) {
                    if(AudioManager.instance) {
                        AudioManager.instance.playLoop(SoundType.MOVE_WATER);
                        AudioManager.instance.stopLoop(SoundType.MOVE_SOLID);
                    }
                }
            } else {
                // 没在走，或者主角在天上飞/跳跃，立刻闭嘴
                if(AudioManager.instance) {
                    AudioManager.instance.stopLoop(SoundType.MOVE_SOLID);
                    AudioManager.instance.stopLoop(SoundType.MOVE_WATER);
                }
            }
            // ==========================================

            if (isGrounded) {
                this.coyoteTimer = this.coyoteDuration;
            } else {
                this.coyoteTimer -= deltaTime;
            }

            this.jumpBufferTimer -= deltaTime;

            if (this.jumpBufferTimer > 0 && isGrounded) {
                this.performJump();
            }
        } else {
            // 💡 安全防线：如果游戏暂停、玩家死亡或失去控制权，必须强制打断脚步声循环
            if(AudioManager.instance) {
                AudioManager.instance.stopLoop(SoundType.MOVE_SOLID);
                AudioManager.instance.stopLoop(SoundType.MOVE_WATER);
            }
        }

        if (this.detachedBodyNode && this.detachedBodyNode.isValid && this.bodyFlyCooldownOver && this.bodyLockX !== null) {
            let pos = this.detachedBodyNode.position;
            this.detachedBodyNode.setPosition(this.bodyLockX, pos.y, pos.z);
            let bodyRb = this.detachedBodyNode.getComponent(RigidBody2D);
            if (bodyRb) bodyRb.linearVelocity = new Vec2(0, bodyRb.linearVelocity.y);
        }

        if (this.detachedBaseNode && this.detachedBaseNode.isValid && this.baseFlyCooldownOver) {
            if (!this.hasBody && this.baseLockX !== null) {
                let pos = this.detachedBaseNode.position;
                this.detachedBaseNode.setPosition(this.baseLockX, pos.y, pos.z);
                let baseRb = this.detachedBaseNode.getComponent(RigidBody2D);
                if (baseRb) baseRb.linearVelocity = new Vec2(0, baseRb.linearVelocity.y);
            } else {
                this.baseLockX = this.detachedBaseNode.position.x;
            }
        }

        // 动画更新
        this.updateAnimation(deltaTime);
    }

    /**
     * 根据角色状态选择并播放动画
     */
    private updateAnimation(_deltaTime: number) {
        if (!this.anim) return;

        // 非固态不播放行走/跳跃动画
        if (this.currentState !== PlayerState.SOLID) return;

        let clipName: string;

        // 确定使用哪套动画（anim_1 / anim_2 / anim_3）
        if (!this.hasBody && !this.hasBase) {
            // 仅头部 → 待机
            clipName = 'anim_1_idle';
        } else if (this.hasBody && !this.hasBase) {
            // 两段体
            clipName = this.getAnimClip_2();
        } else {
            // 三段体
            clipName = this.getAnimClip_3();
        }

        this.playAnim(clipName);

        // 💡 修复：只有当目标朝向和当前实际朝向不一致时，才调用 setScale！
        if (this.lastFacingDir !== 0) {
            let scale = this.node.scale;
            let targetScaleX = Math.abs(scale.x) * this.lastFacingDir;
            
            // 加入状态拦截：拒绝无意义的逐帧设值
            if (scale.x !== targetScaleX) {
                this.node.setScale(targetScaleX, scale.y, scale.z);
            }
        }
    }

    /**
     * 三段体动画选择
     */
    private getAnimClip_3(): string {
        let velocity = this.rb ? this.rb.linearVelocity.y : 0;
        let isGrounded = this.groundContacts > 0 && Math.abs(velocity) < 1.5;

        if (!isGrounded) {
            return 'anim_3_jump';
        }
        if (this.moveDir !== 0) {
            return 'anim_3_walk';
        }
        return 'anim_3_idle';
    }

    /**
     * 两段体动画选择
     */
    private getAnimClip_2(): string {
        let velocity = this.rb ? this.rb.linearVelocity.y : 0;
        let isGrounded = this.groundContacts > 0 && Math.abs(velocity) < 1.5;

        if (!isGrounded) {
            return 'anim_2_jump';
        }
        if (this.moveDir !== 0) {
            return 'anim_2_walk';
        }
        return 'anim_2_idle';
    }

    /**
     * 播放指定动画（避免重复播放同一个）
     */
    private playAnim(clipName: string) {
        if (!this.anim) return;
        if (this.currentAnimClip === clipName) return; // 已在播放，不重复触发

        this.currentAnimClip = clipName;
        this.anim.play(clipName);
    }
}
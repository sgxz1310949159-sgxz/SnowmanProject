import { _decorator, Component, Node, input, Input, EventKeyboard, KeyCode, RigidBody2D, Vec2, BoxCollider2D, Collider2D, Contact2DType, IPhysics2DContact, Prefab, instantiate, Size, Vec3, director, find, SpriteFrame, Sprite, UITransform } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('PlayerController')
export class PlayerController extends Component {

    private rb: RigidBody2D | null = null;
    private collider: BoxCollider2D | null = null; 
    private moveDir: number = 0; 
    private lastFacingDir: number = 1; 

    // ======== 系统状态大管家 ========
    public isGameActive: boolean = true; 
    public isPaused: boolean = false;    

    // ======== 核心物理状态 ========
    public hasBody: boolean = true; 
    public hasBase: boolean = true; 
    private detachedBodyNode: Node | null = null;
    private detachedBaseNode: Node | null = null;
    private bodyLockX: number | null = null; 
    private baseLockX: number | null = null; 
    private bodyFlyCooldownOver: boolean = true;
    private baseFlyCooldownOver: boolean = true;

    // ======== 预制体绑定 (需在编辑器拖拽) ========
    @property(Prefab) public bodyPrefab: Prefab | null = null;
    @property(Prefab) public basePrefab: Prefab | null = null;
    @property(Node) public fakeBodyNode: Node | null = null;
    @property(Node) public fakeBaseNode: Node | null = null;

    // ======== 美术蒙皮 (替换掉原来的 fakeBodyNode 和 fakeBaseNode) ========
    @property(SpriteFrame) public skinHead: SpriteFrame | null = null;       // 仅头的图片
    @property(SpriteFrame) public skinTwo: SpriteFrame | null = null;        // 头+身体的图片
    @property(SpriteFrame) public skinThree: SpriteFrame | null = null;      // 完整雪人的图片

    // ======== 数值设定 ========
    @property public moveSpeed: number = 5;
    @property public jumpForceHead: number = 15;     
    @property public jumpForceTwo: number = 35;      
    @property public jumpForceThree: number = 60; 
    @property public throwForceX: number = 25; 
    // 💡 新增：拆卸时的向上反冲力（二段跳力度）
    @property public detachUpForce: number = 15;

    // ======== 自动寻路的节点引用 ========
    public loseUI: Node | null = null;  
    public pauseUI: Node | null = null; 
    public btnLeft: Node | null = null;
    public btnRight: Node | null = null;
    public btnJump: Node | null = null;
    public btnDetach: Node | null = null;
    public btnAssemble: Node | null = null; 

    start() {
        // ======== 💡 终极解放：全图雷达自动绑定系统 (统一寻找 GameUI) ========
        this.loseUI = find("GameUI/LosePanel");
        this.pauseUI = find("GameUI/PausePanel");
        this.btnLeft = find("GameUI/BtnLeft");
        this.btnRight = find("GameUI/BtnRight");
        this.btnJump = find("GameUI/BtnJump");
        this.btnDetach = find("GameUI/BtnDetach");
        this.btnAssemble = find("GameUI/BtnAssemble");

        // 为按钮自动挂载事件 (注意最后面的 this 代表作用域)
        let btnPause = find("GameUI/BtnPause");
        if (btnPause) btnPause.on(Node.EventType.TOUCH_END, this.onBtnPauseClick, this);

        let btnResume = find("GameUI/PausePanel/BtnResume");
        if (btnResume) btnResume.on(Node.EventType.TOUCH_END, this.onBtnResumeClick, this);

        let btnRestartPause = find("GameUI/PausePanel/BtnRestart_Pause");
        if (btnRestartPause) btnRestartPause.on(Node.EventType.TOUCH_END, this.onBtnRestartClick, this);

        let btnRestartLose = find("GameUI/LosePanel/BtnRestart");
        if (btnRestartLose) btnRestartLose.on(Node.EventType.TOUCH_END, this.onBtnRestartClick, this);
        // ===================================================================

        this.rb = this.getComponent(RigidBody2D);
        this.collider = this.getComponent(BoxCollider2D); 
        
        if (this.rb) this.rb.enabledContactListener = true; 
        if (this.collider) this.collider.friction = 0.0;

        this.updateColliderSize();

        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
        this.bindUIEvents();
    }

    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
    }

    bindUIEvents() {
        if (this.btnLeft) {
            this.btnLeft.on(Node.EventType.TOUCH_START, () => { if(this.isGameActive && !this.isPaused) this.moveDir = -1; }, this);
            this.btnLeft.on(Node.EventType.TOUCH_END, () => { if(this.moveDir === -1) this.moveDir = 0; }, this);
            this.btnLeft.on(Node.EventType.TOUCH_CANCEL, () => { if(this.moveDir === -1) this.moveDir = 0; }, this); 
        }
        if (this.btnRight) {
            this.btnRight.on(Node.EventType.TOUCH_START, () => { if(this.isGameActive && !this.isPaused) this.moveDir = 1; }, this);
            this.btnRight.on(Node.EventType.TOUCH_END, () => { if(this.moveDir === 1) this.moveDir = 0; }, this);
            this.btnRight.on(Node.EventType.TOUCH_CANCEL, () => { if(this.moveDir === 1) this.moveDir = 0; }, this);
        }
        // 💡 以下为补充的判定：确保在冻结状态下，所有 UI 动作按钮都失效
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
        if (!this.isGameActive || this.isPaused) return; 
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
        if (!this.isGameActive || this.isPaused) return;
        switch(event.keyCode) {
            case KeyCode.KEY_A: if (this.moveDir === -1) this.moveDir = 0; break;
            case KeyCode.KEY_D: if (this.moveDir === 1) this.moveDir = 0; break;
        }
    }

    // ======== 系统级操作方法 ========
    
    public setControlEnable(enable: boolean) {
        this.isGameActive = enable;
        if (!enable) {
            this.moveDir = 0;
            // 刹车保留 Y 轴速度（允许自然掉落），清空 X 轴速度
            if (this.rb) this.rb.linearVelocity = new Vec2(0, this.rb.linearVelocity.y);
        }
    }

    public triggerLose() {
        if (!this.isGameActive) return;
        console.log("❌ 掉出边界，游戏失败！");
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

    // ======== 核心物理与组装逻辑 ========

    jump() {
        if (!this.isGameActive || this.isPaused) return;
        if (this.rb && Math.abs(this.rb.linearVelocity.y) < 0.05) {
            let currentVelocity = this.rb.linearVelocity;
            this.rb.linearVelocity = new Vec2(currentVelocity.x, 0); 
            
            let appliedForce = this.jumpForceHead;
            if (this.hasBody && this.hasBase) appliedForce = this.jumpForceThree; 
            else if (this.hasBody && !this.hasBase) appliedForce = this.jumpForceTwo;   

            this.rb.applyLinearImpulseToCenter(new Vec2(0, appliedForce), true);
        }
    }

    updateColliderSize() {
        if (!this.collider) return;

        let sprite = this.getComponent(Sprite);
        let uiTrans = this.getComponent(UITransform);

        if (this.hasBody && this.hasBase) {
            // ================= 三段完全体 =================
            // 物理：总高 117，偏移量 = -(117-35)/2 = -41
            this.collider.size = new Size(64, 117); 
            this.collider.offset = new Vec2(0, -41);
            if (sprite && this.skinThree) sprite.spriteFrame = this.skinThree;
            
            // 视觉：高 117，锚点 Y = 1 - (17.5/117) = 0.8504
            if (uiTrans) {
                uiTrans.setContentSize(new Size(94, 117));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.85)); 
            }
        } else if (this.hasBody && !this.hasBase) {
            // ================= 两段体 =================
            // 物理：总高 67，偏移量 = -(67-35)/2 = -16
            this.collider.size = new Size(48, 67); 
            this.collider.offset = new Vec2(0, -16);
            if (sprite && this.skinTwo) sprite.spriteFrame = this.skinTwo;
            
            // 视觉：高 67，锚点 Y = 1 - (17.5/67) = 0.7388
            if (uiTrans) {
                uiTrans.setContentSize(new Size(94, 67));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.739)); 
            }
        } else {
            // ================= 仅头部 =================
            // 物理与视觉完全重合：高 35，锚点居中 0.5
            this.collider.size = new Size(39, 35); 
            this.collider.offset = new Vec2(0, 0);
            if (sprite && this.skinHead) sprite.spriteFrame = this.skinHead;
            
            if (uiTrans) {
                uiTrans.setContentSize(new Size(39, 35));
                uiTrans.setAnchorPoint(new Vec2(0.5, 0.5));
            }
        }

        this.collider.apply(); 
        if (this.rb) this.rb.wakeUp();
    }

    detachPart() {
        if (!this.isGameActive || this.isPaused) return;
        if (this.hasBase) {
            this.hasBase = false;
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

                // 💡 新增：给主角（头）自身一个向上的反冲力，实现二段跳！
                   if (this.rb) {
                       // 先把 Y 轴速度清零，保证每次拆卸跳跃的高度一致
                       this.rb.linearVelocity = new Vec2(this.rb.linearVelocity.x, 0);
                       this.rb.applyLinearImpulseToCenter(new Vec2(0, this.detachUpForce), true);
                   }
            }
        } else if (this.hasBody) {
            this.hasBody = false;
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

                // 💡 新增：给主角（头）自身一个向上的反冲力，实现二段跳！
                   if (this.rb) {
                       // 先把 Y 轴速度清零，保证每次拆卸跳跃的高度一致
                       this.rb.linearVelocity = new Vec2(this.rb.linearVelocity.x, 0);
                       this.rb.applyLinearImpulseToCenter(new Vec2(0, this.detachUpForce), true);
                   }
            }
        }
    }

    assemblePart() {
        if (!this.isGameActive || this.isPaused) return;
        const PICKUP_RANGE = 150;

        if (!this.hasBody && this.detachedBodyNode && this.detachedBodyNode.isValid) {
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
                this.updateColliderSize();
                return; 
            }
        }

        if (this.hasBody && !this.hasBase && this.detachedBaseNode && this.detachedBaseNode.isValid) {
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
                this.updateColliderSize();
                return;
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
            this.rb.linearVelocity = new Vec2(this.moveDir * this.moveSpeed, velocity.y);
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
    }
}
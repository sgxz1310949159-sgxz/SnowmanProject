import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact, RigidBody2D, director, find, sys } from 'cc'; // 💡 引入 sys
const { ccclass, property } = _decorator;

@ccclass('WinZone')
export class WinZone extends Component {

    @property public nextLevelName: string = "Level_1"; 
    // 💡 新增：当前关卡的编号，Level_0填0，Level_1填1
    @property public currentLevelIndex: number = 0; 
    
    public winUI: Node | null = null; 
    private hasTriggered: boolean = false; 

    start() {
        let rb = this.getComponent(RigidBody2D);
        if (rb) rb.enabledContactListener = true;

        let collider = this.getComponent(Collider2D);
        if (collider) collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);

        this.winUI = find("GameUI/WinPanel");
        let btnNext = find("GameUI/WinPanel/BtnNext");
        
        if (btnNext) btnNext.on(Node.EventType.TOUCH_END, this.onNextLevelBtnClick, this);
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (this.hasTriggered) return;

        if (otherCollider.node.name === 'Player') {
            this.hasTriggered = true;
            console.log("成功找回鼻子！保存进度并弹出胜利界面！");

            // 💡 ===== 本地存档逻辑 =====
            // 获取当前历史最高解锁进度，如果没有则默认为 0
            let maxUnlocked = sys.localStorage.getItem("MaxUnlockedLevel");
            let currentMax = maxUnlocked ? parseInt(maxUnlocked) : 0;
            
            // 如果通关了当前关，解锁下一关（当前 index + 1）
            let unlockNext = this.currentLevelIndex + 1;
            if (unlockNext > currentMax) {
                sys.localStorage.setItem("MaxUnlockedLevel", unlockNext.toString());
                console.log("🔓 已成功解锁新关卡：", unlockNext);
            }
            // ============================
            
            let playerCtrl = otherCollider.getComponent("PlayerController") as any;
            if (playerCtrl && playerCtrl.setControlEnable) {
                playerCtrl.setControlEnable(false); // 冻结主角
            }

            if (this.winUI) {
                setTimeout(() => { this.winUI.active = true; }, 10);
            }
        }
    }

    public onNextLevelBtnClick() {
        if (this.nextLevelName !== "") director.loadScene(this.nextLevelName);
    }
}
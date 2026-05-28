import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact, RigidBody2D, director, find, sys } from 'cc'; 
// 💡 新增：引入主角控制器和状态枚举
import { PlayerController, PlayerState } from './PlayerController';
const { ccclass, property } = _decorator;

@ccclass('WinZone')
export class WinZone extends Component {

    @property public nextLevelName: string = "Level_1"; 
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
            
            // 💡 新增核心拦截防线：获取主角组件，如果是水态或气态，直接退出，不当做通关！
            let playerCtrl = otherCollider.node.getComponent(PlayerController);
            if (playerCtrl && playerCtrl.currentState !== PlayerState.SOLID) {
                return; 
            }

            // --- 下方为你原本完美无缺的通关与存档逻辑 ---
            this.hasTriggered = true;
            console.log("成功找回鼻子！保存进度并弹出胜利界面！");

            let maxUnlocked = sys.localStorage.getItem("MaxUnlockedLevel");
            let currentMax = maxUnlocked ? parseInt(maxUnlocked) : 0;
            
            let unlockNext = this.currentLevelIndex + 1;
            if (unlockNext > currentMax) {
                sys.localStorage.setItem("MaxUnlockedLevel", unlockNext.toString());
                console.log("🔓 已成功解锁新关卡：", unlockNext);
            }
            
            // 冻结主角 (这里直接使用刚才获取好的 playerCtrl)
            if (playerCtrl && playerCtrl.setControlEnable) {
                playerCtrl.setControlEnable(false); 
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
import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact, Enum, Sprite, SpriteFrame, find, input, Input, EventKeyboard, KeyCode } from 'cc';
import { PlayerController, PlayerState } from './PlayerController'; 
import { AudioManager, SoundType } from './AudioManager';
const { ccclass, property } = _decorator;

export enum TempType { HEAT, COLD }
export enum TempIntensity { MILD, STRONG }
Enum(TempType); Enum(TempIntensity);

@ccclass('TemperatureTrigger')
export class TemperatureTrigger extends Component {

    @property({ type: TempType }) public type: TempType = TempType.HEAT;
    @property({ type: TempIntensity }) public intensity: TempIntensity = TempIntensity.MILD;

    @property(SpriteFrame) public spriteOff: SpriteFrame | null = null; 
    @property(SpriteFrame) public spriteOn: SpriteFrame | null = null;  
    @property(Node) public interactButton: Node | null = null;          

    private isMachineOn: boolean = false;
    private machineTimer: number = 0;        
    
    // 💡 终极升级：使用 Map 独立记录机器内每一个对象（主角或零件）的受热/受冷时间！
    private activeTargets: Map<Node, number> = new Map();

    start() {
        if (this.interactButton) {
            this.interactButton.active = false;
            this.interactButton.on(Node.EventType.TOUCH_END, this.turnOnMachine, this);
        }
        this.updateVisual(false);

        let collider = this.getComponent(Collider2D);
        if (collider) {
            collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            collider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }
        // 💡 注册键盘监听
        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    }

    // 💡 防止内存泄漏
    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    }

    // 💡 键盘按下回调
    onKeyDown(event: EventKeyboard) {
        if (event.keyCode === KeyCode.KEY_L) {
            // 同理，只要 UI 按钮亮着，按 L 就生效
            if (this.interactButton && this.interactButton.active) {
                this.turnOnMachine();
            }
        }
    }

    turnOnMachine() {
        if (this.isMachineOn) return; 
        if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.BUTTON_CLICK);
        this.isMachineOn = true;
        this.machineTimer = 3.0; 
        this.updateVisual(true);
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let node = otherCollider.node;

        // 💡 识别对象：如果是主角、身体零件、或基座零件
        let isPlayer = node.name === 'Player';
        let isPart = node.name.includes('Body') || node.name.includes('Base');

        if (isPlayer || isPart) {
            // 初始化这个对象的倒计时（如果还没记录的话）
            if (!this.activeTargets.has(node)) {
                this.activeTargets.set(node, 0);
            }
            if (isPlayer && this.interactButton) this.interactButton.active = true;
        }
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let node = otherCollider.node;

        // 对象离开，彻底移除记录，时间清零
        if (this.activeTargets.has(node)) {
            this.activeTargets.delete(node);
        }

        if (node.name === 'Player' && this.interactButton) {
            this.interactButton.active = false;
        }
    }

    update(dt: number) {
        if (this.isMachineOn) {
            this.machineTimer -= dt;
            if (this.machineTimer <= 0) {
                this.isMachineOn = false;
                this.updateVisual(false);
                // 机器关机，清空所有人的加热时间，但保留他们在 Map 中（防止他们还在范围内却无法再次加热）
                for (let key of this.activeTargets.keys()) {
                    this.activeTargets.set(key, 0); 
                }
            }
        }

        // 💡 并发加热逻辑：遍历所有在范围内的对象，给它们各自加时间
        if (this.isMachineOn) {
            for (let [node, time] of this.activeTargets.entries()) {
                if (!node.isValid) {
                    this.activeTargets.delete(node);
                    continue;
                }

                let newTime = time + dt;
                this.activeTargets.set(node, newTime);
                
                // 各自呆满 1 秒，各自触发变化！
                if (newTime >= 1.0) {
                    this.processStateChange(node);
                    this.activeTargets.set(node, 0); // 变完后清零防止重复触发
                }
            }
        }
    }

    private updateVisual(isOn: boolean) {
        let sprite = this.getComponent(Sprite);
        if (sprite) sprite.spriteFrame = isOn ? this.spriteOn : this.spriteOff;
    }

    /**
     * 💡 状态矩阵：智能识别并派发变换命令给主体或零件
     */
    private processStateChange(node: Node) {
        // 获取主控台
        let mainPlayer = node.name === 'Player' ? node : (node.parent?.getChildByName('Player') || find("Canvas/Player"));
        if (!mainPlayer) return;
        let mainCtrl = mainPlayer.getComponent(PlayerController);
        if (!mainCtrl) return;

        // 确定当前受热对象的 State
        let isMain = node.name === 'Player';
        let currentState = PlayerState.SOLID;

        if (isMain) currentState = mainCtrl.currentState;
        else if (node.name.includes('Body')) currentState = mainCtrl.bodyPartState;
        else if (node.name.includes('Base')) currentState = mainCtrl.basePartState;

        let nextState = currentState;

        // 逻辑矩阵
        if (this.type === TempType.HEAT) {
            if (this.intensity === TempIntensity.MILD && currentState === PlayerState.SOLID) nextState = PlayerState.WATER;
            else if (this.intensity === TempIntensity.STRONG && (currentState === PlayerState.SOLID || currentState === PlayerState.WATER)) nextState = PlayerState.GAS;
        } else if (this.type === TempType.COLD) {
            if (this.intensity === TempIntensity.MILD && currentState === PlayerState.GAS) nextState = PlayerState.WATER;
            else if (this.intensity === TempIntensity.STRONG && (currentState === PlayerState.GAS || currentState === PlayerState.WATER)) nextState = PlayerState.SOLID;
        }

        // 发送变身指令
        if (nextState !== currentState) {
            if (isMain) mainCtrl.changeState(nextState);
            else mainCtrl.changePartState(node, nextState);
        }
    }
}
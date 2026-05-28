import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact } from 'cc';
import { PlayerController, PlayerState } from './PlayerController';
const { ccclass, property } = _decorator;

@ccclass('PressurePlate')
export class PressurePlate extends Component {

    // 💡 弹起状态的子节点 (对应 red_button0)
    @property(Node)
    public unpressedNode: Node | null = null;
    
    // 💡 按下状态的子节点 (对应 red_button1)
    @property(Node)
    public pressedNode: Node | null = null;

    private objectsOnPlate: Set<Node> = new Set();
    public isPressed: boolean = false;

    // 💡 新增：防抖延迟时间（秒），0.1秒足以过滤物理抖动，又不会让人觉得迟钝
    @property public releaseDelay: number = 0.1;
    private releaseTimer: number = 0;

    start() {
        // 这里的 Collider 获取的是父节点上的 Sensor 感应区
        let sensorCollider = this.getComponent(Collider2D);
        if (sensorCollider) {
            sensorCollider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            sensorCollider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }
        this.updateVisuals(false); // 初始为弹起状态
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (otherCollider && otherCollider.node) {
            this.objectsOnPlate.add(otherCollider.node);
        }
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (otherCollider && otherCollider.node) {
            this.objectsOnPlate.delete(otherCollider.node);
        }
    }

    update(dt: number) {
        let shouldPress = false;

        for (let node of this.objectsOnPlate) {
            if (!node || !node.isValid) {
                this.objectsOnPlate.delete(node);
                continue;
            }

            let playerCtrl = node.getComponent(PlayerController);
            if (playerCtrl) {
                // 💡 新增核心拦截：只有当主角是【固态】时才允许触发压板！水态(WATER)和气态(GAS)直接跳过不计重
                if (playerCtrl.currentState !== PlayerState.SOLID) continue;

                // 有身体或有基座才够重（原本的逻辑保持不变）
                if (playerCtrl.hasBody || playerCtrl.hasBase) {
                    shouldPress = true; break; 
                }
            } else if (node.name.includes('Body') || node.name.includes('Base')) {
                // 拆下的零件也够重
                shouldPress = true; break;
            }
        }

        // 💡 核心防抖逻辑：敏捷触发，延迟弹起
        if (shouldPress) {
            // 只要有人踩着，计时器永远是满的
            this.releaseTimer = this.releaseDelay; 
            // 敏捷性：立刻触发压下状态
            this.setPressedState(true); 
        } else {
            // 没有人踩着时，开始倒计时
            if (this.releaseTimer > 0) {
                this.releaseTimer -= dt;
            } else {
                // 只有倒计时彻底结束，才允许机关弹起
                this.setPressedState(false); 
            }
        }
    }

    private setPressedState(pressed: boolean) {
        if (this.isPressed === pressed) return;
        this.isPressed = pressed;

        // 切换实体节点的显隐，物理碰撞体会自动跟随生效/失效！
        this.updateVisuals(pressed);

        // 💡 疯狂广播信号！
        this.node.emit('plate_state_changed', this.isPressed);
        console.log(`📡 [压板 ${this.node.name}] 状态改变发射信号 -> ${this.isPressed ? '被压下' : '已弹起'}`);
    }

    private updateVisuals(pressed: boolean) {
        if (this.unpressedNode) this.unpressedNode.active = !pressed;
        if (this.pressedNode) this.pressedNode.active = pressed;
    }
}
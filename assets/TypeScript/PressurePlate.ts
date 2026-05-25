import { _decorator, Component, Node, BoxCollider2D, Contact2DType, IPhysics2DContact, Collider2D, Vec3 } from 'cc';
import { PlayerController } from './PlayerController'; // 确保路径正确
const { ccclass, property } = _decorator;

@ccclass('PressurePlate')
export class PressurePlate extends Component {

    // 使用 Set 来存储当前压在上面的所有节点，防止重复
    private objectsOnPlate: Set<Node> = new Set();
    
    // 当前压板的状态
    public isPressed: boolean = false;
    
    // 记录初始 Y 坐标，用于视觉下沉效果
    private originalY: number = 0;
    
    // 压下时的下沉深度（像素）
    @property pressDepth: number = 5;

    start() {
        this.originalY = this.node.position.y;

        let collider = this.getComponent(BoxCollider2D);
        if (collider) {
            // 监听传感器的进入和离开事件
            collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            collider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }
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
        // 实时检测压板上是否有“足够重”的物体
        let shouldPress = false;

        for (let node of this.objectsOnPlate) {
            // 节点可能在拆卸/销毁时变无效，清理掉
            if (!node || !node.isValid) {
                this.objectsOnPlate.delete(node);
                continue;
            }

            // 情况 1：是主角自身
            let playerCtrl = node.getComponent(PlayerController);
            if (playerCtrl) {
                // 逻辑：只要有身体或者有基座，就是“重”的；如果两个都没（仅头），则不触发
                if (playerCtrl.hasBody || playerCtrl.hasBase) {
                    shouldPress = true;
                    break; 
                }
            } 
            // 情况 2：是拆卸下来的零件 (Body 或 Base)
            else if (node.name.includes('Body') || node.name.includes('Base')) {
                // 只要零件在压板上，就足够重
                shouldPress = true;
                break;
            }
        }

        // 更新状态并触发视觉变化
        this.setPressedState(shouldPress);
    }

    private setPressedState(pressed: boolean) {
        // 如果状态没变，直接返回
        if (this.isPressed === pressed) return;
        
        this.isPressed = pressed;

        // 视觉反馈：压板下沉或升起
        let targetY = pressed ? (this.originalY - this.pressDepth) : this.originalY;
        this.node.setPosition(new Vec3(this.node.position.x, targetY, this.node.position.z));

        // 💡 核心接口：向外广播信号！
        // 之后的“门”或者“地台”只需要监听 'plate_state_changed' 这个事件就可以了
        this.node.emit('plate_state_changed', this.isPressed);
        
        // 方便测试的控制台输出
        if (this.isPressed) {
            console.log("🟢 压板被触发了！(重量达标)");
        } else {
            console.log("🔴 压板弹起了！(重量不足或无物体)");
        }
    }
}
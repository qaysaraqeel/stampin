import { initial } from '../lib/format'

/** The face the customer picked, or the first letter of the name until then. */
export default function MemberAvatar({ member }: { member: { name: string; face: number | null } }) {
  return <span className="member-avatar">{member.face ? <img src={`/faces/${member.face}.svg`} alt="" /> : initial(member.name)}</span>
}

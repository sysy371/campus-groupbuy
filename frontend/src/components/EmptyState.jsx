import emptyBox from '../assets/images/empty-box.svg';

/** 보여 줄 내용이 없을 때의 안내. 그림은 장식이라 화면 낭독기에는 읽히지 않게 한다(alt=""). */
export default function EmptyState({ image = emptyBox, children }) {
  return (
    <div className="empty">
      <img src={image} alt="" className="empty-image" width="240" height="168" />
      {children}
    </div>
  );
}

// 对话区有新话时：滚到导师最新那句的开头；放得下就一直滚到底，让作答区也露出来。
export function scrollToLatest(box: HTMLElement | null, reduced: boolean) {
  if (!box) return;
  const tutors = box.querySelectorAll<HTMLElement>('.turn.tutor');
  const last = tutors[tutors.length - 1];
  const bottom = box.scrollHeight - box.clientHeight;
  const top = last ? Math.min(bottom, Math.max(0, last.offsetTop - 12)) : bottom;
  box.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
}

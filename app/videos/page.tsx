'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { deleteProject, listProjects, type Project } from '@/lib/db';

export default function VideosPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);

  async function refresh() {
    setProjects(await listProjects());
  }

  useEffect(() => { refresh(); }, []);

  async function remove(id: string) {
    if (!confirm('هتمسح المشروع ده نهائي؟')) return;
    await deleteProject(id);
    await refresh();
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-8">
      <header className="mb-8 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">
            <span className="bg-gradient-to-l from-violet-400 to-blue-400 bg-clip-text text-transparent">فيديوهاتي</span>
          </h1>
          <p className="mt-1 text-sm text-violet-200/60">كل مشاريعك محفوظة في المتصفح، من غير أي حساب</p>
        </div>
        <Link href="/" className="btn-ghost">الاستوديو</Link>
      </header>

      {projects === null && <p className="text-sm text-violet-200/60">بجيب مشاريعك...</p>}

      {projects && projects.length === 0 && (
        <div className="panel p-10 text-center">
          <p className="text-lg font-bold text-white">لسه مفيش فيديوهات</p>
          <p className="mt-2 text-sm text-violet-200/60">ابدأ أول مشروع من الاستوديو وارجع هنا تلاقيه محفوظ.</p>
          <Link href="/" className="btn-primary mt-6 inline-block">ابدأ فيديو جديد</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {projects?.map((project) => (
          <article key={project.id} className="panel overflow-hidden">
            {project.scenes?.[0]?.image ? (
              <img src={project.scenes[0].image} alt={project.title} className="h-40 w-full object-cover opacity-90" />
            ) : (
              <div className="h-40 w-full bg-gradient-to-br from-violet-600/30 to-blue-600/20" />
            )}
            <div className="p-4">
              <h2 className="line-clamp-1 text-base font-bold text-white">{project.title || project.idea || 'مشروع بدون عنوان'}</h2>
              <p className="mt-1 text-xs text-violet-200/60">
                {project.scenes?.length || 0} مشاهد · {new Date(project.updatedAt).toLocaleDateString('ar-EG')}
                {project.video ? ` · ${(project.video.size / 1048576).toFixed(1)} ميجا` : ''}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <Link href={`/?open=${project.id}`} className="btn-ghost">افتح</Link>
                {project.video && (
                  <button
                    className="btn-ghost"
                    onClick={() => {
                      const url = URL.createObjectURL(project.video!);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${(project.title || 'raed-ai').replace(/[\\/:*?"<>|]/g, '-')}.mp4`;
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 4000);
                    }}
                  >نزّل</button>
                )}
                <button className="btn-ghost text-red-300" onClick={() => remove(project.id)}>امسح</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

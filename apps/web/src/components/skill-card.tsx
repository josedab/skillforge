interface Skill {
  name: string;
  description: string;
  version: string;
  author: string;
  category: string;
  downloads: number;
  rating: number;
  isFree: boolean;
  isVerified: boolean;
  price?: number;
}

interface SkillCardProps {
  skill: Skill;
}

export function SkillCard({ skill }: SkillCardProps) {
  const formattedDownloads =
    skill.downloads >= 1000
      ? `${(skill.downloads / 1000).toFixed(1)}K`
      : skill.downloads.toString();

  return (
    <a
      href={`/skills/${encodeURIComponent(skill.name)}`}
      className="bg-white rounded-lg border border-gray-200 p-6 hover:shadow-lg transition-shadow"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          <h3 className="font-semibold text-gray-900 text-lg truncate">
            {skill.name}
          </h3>
          <p className="text-sm text-gray-500">{skill.author}</p>
        </div>
        {skill.isVerified && (
          <span className="bg-green-100 text-green-700 text-xs px-2 py-1 rounded">
            ✓ Verified
          </span>
        )}
      </div>

      <p className="text-gray-600 text-sm mb-4 line-clamp-2">
        {skill.description}
      </p>

      <div className="flex items-center justify-between text-sm">
        <div className="flex items-center gap-3 text-gray-500">
          <span>★ {skill.rating.toFixed(1)}</span>
          <span>↓ {formattedDownloads}</span>
        </div>
        <div>
          {skill.isFree ? (
            <span className="text-green-600 font-medium">Free</span>
          ) : (
            <span className="text-gray-900 font-medium">
              ${skill.price}/mo
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-gray-100">
        <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded">
          {skill.category}
        </span>
        <span className="text-xs text-gray-400 ml-2">v{skill.version}</span>
      </div>
    </a>
  );
}

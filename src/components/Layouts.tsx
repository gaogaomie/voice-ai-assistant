import { Link, Outlet, useLocation } from "react-router-dom";

// 定义菜单项类型
interface MenuItem {
  title: string;
  path: string;
}

const menuItems: MenuItem[] = [
  { title: "浏览器内置asr tts", path: "/" },
  { title: "scriptprocess", path: "/scriptprocess" },
  { title: "audioworklet", path: "/audioworklet" },
];

const Layout = () => {
  const location = useLocation();

  return (
    // 使用 Flex 布局，最小高度为视口高度
    <div className="flex min-h-screen bg-gray-50">
      {/* 左侧菜单 */}
      <nav className="w-64 bg-gradient-to-b from-gray-900 to-gray-800 text-white shadow-lg">
        <div className="p-6">
          <h2 className="text-2xl font-bold mb-8 text-center bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-500">
            Web Speech
          </h2>
          <ul>
            {menuItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <li key={item.path} className="mb-2">
                  {/* 使用 Tailwind 类控制样式 */}
                  <Link
                    to={item.path}
                    className={`
                      block py-3 px-4 rounded-lg transition-all duration-300 ease-in-out
                      ${
                        isActive
                          ? "bg-linear-to-r from-blue-500 to-indigo-600 text-white shadow-md"
                          : "text-gray-300 hover:text-white hover:bg-gray-700/50"
                      }
                    `}
                  >
                    {item.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {/* 右侧内容区域 */}
      <main className="h-screen p-2 overflow-y-auto bg-white w-full border border-gray-100 rounded-3xl shadow-2xl">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;

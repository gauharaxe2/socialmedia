import { createApiClient, brand, t, type AuthUser, type Lang, type OAuthProviderId, type PostCard } from "@snapglint/shared";
import { NavigationContainer, DarkTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { FlatList, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

const api = createApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL || "http://127.0.0.1:4000",
});

const Tabs = createBottomTabNavigator();
const navy = brand.colors.navy;
const gold = brand.colors.gold;

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lang, setLang] = useState<Lang>("en");

  function signIn(nextToken: string, nextUser: AuthUser) {
    api.setToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setLang(nextUser.language);
  }

  if (token && user && !user.usernameSet) {
    return (
      <SafeAreaView style={styles.screen}>
        <SetupUsername
          lang={lang}
          onDone={(next) => {
            setUser(next);
          }}
        />
      </SafeAreaView>
    );
  }

  if (!token || !user) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        <Login onSuccess={signIn} lang={lang} setLang={setLang} />
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer theme={{ ...DarkTheme, colors: { ...DarkTheme.colors, background: "#0b0f19", card: navy, primary: gold, text: "#f8fafc", border: "#334155", notification: gold } }}>
      <StatusBar style="light" />
      <Tabs.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: navy },
          headerTintColor: gold,
          tabBarStyle: { backgroundColor: navy, borderTopColor: "#334155" },
          tabBarActiveTintColor: gold,
          tabBarInactiveTintColor: "#94a3b8",
        }}
      >
        <Tabs.Screen name="Home" options={{ title: t(lang, "home") }}>
          {() => <Home lang={lang} />}
        </Tabs.Screen>
        <Tabs.Screen name="Explore" options={{ title: t(lang, "explore") }}>
          {() => <Explore lang={lang} />}
        </Tabs.Screen>
        <Tabs.Screen name="Create" options={{ title: t(lang, "create") }}>
          {() => <Create lang={lang} />}
        </Tabs.Screen>
        <Tabs.Screen name="Messages" options={{ title: t(lang, "messages") }}>
          {() => <Messages lang={lang} />}
        </Tabs.Screen>
        <Tabs.Screen name="Profile" options={{ title: t(lang, "profile") }}>
          {() => (
            <Profile
              user={user}
              lang={lang}
              setLang={(next) => {
                setLang(next);
                api.updateMe({ language: next }).then(setUser).catch(() => undefined);
              }}
              onLogout={() => {
                api.logout().catch(() => undefined);
                api.setToken(null);
                setToken(null);
                setUser(null);
              }}
            />
          )}
        </Tabs.Screen>
      </Tabs.Navigator>
    </NavigationContainer>
  );
}

function Login({
  onSuccess,
  lang,
  setLang,
}: {
  onSuccess: (token: string, user: AuthUser) => void;
  lang: Lang;
  setLang: (lang: Lang) => void;
}) {
  const [email, setEmail] = useState("aisha.khan@snapglint.local");
  const [password, setPassword] = useState("demo1234");
  const [error, setError] = useState("");
  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.wordmark}>{brand.name}</Text>
      <Text style={styles.muted}>{brand.tagline[lang]}</Text>
      <View style={styles.row}>
        <Pressable onPress={() => setLang("en")}>
          <Text style={styles.link}>English</Text>
        </Pressable>
        <Pressable onPress={() => setLang("ur")}>
          <Text style={styles.link}>اردو</Text>
        </Pressable>
      </View>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" placeholder={t(lang, "email")} placeholderTextColor="#94a3b8" style={styles.input} />
      <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder={t(lang, "password")} placeholderTextColor="#94a3b8" style={styles.input} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {(["google", "meta", "x", "microsoft"] as OAuthProviderId[]).map((provider) => (
        <Pressable
          key={provider}
          style={styles.button}
          onPress={async () => {
            try {
              const prepared = await api.oauthPrepare(provider);
              if (prepared.mode === "redirect") {
                await Linking.openURL(prepared.url);
                return;
              }
              const issued = await api.oauthDev({ provider, state: prepared.state });
              const session = await api.oauthExchange(issued.code);
              onSuccess(session.token, session.user);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Error");
            }
          }}
        >
          <Text style={styles.buttonText}>{t(lang, "signInWith", { name: t(lang, provider) })}</Text>
        </Pressable>
      ))}
      <Pressable
        style={styles.button}
        onPress={async () => {
          try {
            const result = await api.login({ email, password });
            onSuccess(result.token, result.user);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Error");
          }
        }}
      >
        <Text style={styles.buttonText}>{t(lang, "logIn")}</Text>
      </Pressable>
      <Text style={styles.muted}>{t(lang, "demoPassword")}</Text>
    </ScrollView>
  );
}

function SetupUsername({ lang, onDone }: { lang: Lang; onDone: (user: AuthUser) => void }) {
  const [handle, setHandle] = useState("");
  const [error, setError] = useState("");
  return (
    <View style={styles.pad}>
      <Text style={styles.wordmark}>{brand.name}</Text>
      <Text style={styles.body}>{t(lang, "setupUsername")}</Text>
      <Text style={styles.muted}>{t(lang, "chooseUsername")}</Text>
      <TextInput value={handle} onChangeText={setHandle} autoCapitalize="none" placeholder={t(lang, "username")} placeholderTextColor="#94a3b8" style={styles.input} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={styles.button}
        onPress={async () => {
          try {
            onDone(await api.setUsername(handle.trim().toLowerCase()));
          } catch (err) {
            setError(err instanceof Error ? err.message : "Error");
          }
        }}
      >
        <Text style={styles.buttonText}>{t(lang, "saveChanges")}</Text>
      </Pressable>
    </View>
  );
}

function Home({ lang }: { lang: Lang }) {
  const [posts, setPosts] = useState<PostCard[]>([]);
  useEffect(() => {
    api.feed().then((feed) => setPosts(feed.items.flatMap((item) => (item.kind === "post" ? [item.post] : [])))).catch(() => undefined);
  }, []);
  return (
    <FlatList
      style={{ backgroundColor: "#0b0f19" }}
      data={posts}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={<Text style={styles.note}>{t(lang, "feedNote")}</Text>}
      ListEmptyComponent={<Text style={styles.muted}>{t(lang, "emptyFeed")}</Text>}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.name}>{item.author.displayName}</Text>
          {item.media[0] ? <Text style={styles.muted}>{item.media.length > 1 ? t(lang, "photo") : item.kind}</Text> : null}
          <Text style={styles.body}>{item.caption}</Text>
          <Text style={styles.muted}>{t(lang, "likes", { n: item.likeCount })}</Text>
        </View>
      )}
    />
  );
}

function Explore({ lang }: { lang: Lang }) {
  const [query, setQuery] = useState("");
  const [handles, setHandles] = useState<string[]>([]);
  return (
    <View style={styles.pad}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t(lang, "searchPlaceholder")}
        placeholderTextColor="#94a3b8"
        style={styles.input}
        onSubmitEditing={async () => {
          const result = await api.search(query);
          setHandles(result.users.map((user) => user.handle));
        }}
      />
      {handles.map((handle) => (
        <Text key={handle} style={styles.body}>
          @{handle}
        </Text>
      ))}
    </View>
  );
}

function Create({ lang }: { lang: Lang }) {
  const [caption, setCaption] = useState("");
  const [status, setStatus] = useState("");
  return (
    <View style={styles.pad}>
      <TextInput value={caption} onChangeText={setCaption} placeholder={t(lang, "captionPlaceholder")} placeholderTextColor="#94a3b8" style={[styles.input, { minHeight: 80 }]} multiline />
      <Pressable
        style={styles.button}
        onPress={async () => {
          const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
          if (picked.canceled || !picked.assets[0]) return;
          const asset = picked.assets[0];
          const uploaded = await api.uploadMedia({ uri: asset.uri, name: "photo.jpg", type: asset.mimeType || "image/jpeg" }, "photo.jpg");
          await api.createPost({ caption, mediaIds: [uploaded.id], language: lang });
          setStatus(t(lang, "post"));
          setCaption("");
        }}
      >
        <Text style={styles.buttonText}>{t(lang, "chooseFiles")}</Text>
      </Pressable>
      {status ? <Text style={styles.muted}>{status}</Text> : null}
    </View>
  );
}

function Messages({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<{ id: string; name: string; preview: string }[]>([]);
  useEffect(() => {
    api
      .conversations()
      .then((result) =>
        setRows(
          result.conversations.map((row) => ({
            id: row.id,
            name: row.other.displayName,
            preview: row.lastMessage?.body || "",
          })),
        ),
      )
      .catch(() => undefined);
  }, []);
  return (
    <View style={styles.pad}>
      {rows.length === 0 ? <Text style={styles.muted}>{t(lang, "noMessages")}</Text> : null}
      {rows.map((row) => (
        <View key={row.id} style={styles.card}>
          <Text style={styles.name}>{row.name}</Text>
          <Text style={styles.muted}>{row.preview}</Text>
        </View>
      ))}
    </View>
  );
}

function Profile({
  user,
  lang,
  setLang,
  onLogout,
}: {
  user: AuthUser;
  lang: Lang;
  setLang: (lang: Lang) => void;
  onLogout: () => void;
}) {
  return (
    <View style={styles.pad}>
      <Text style={styles.wordmark}>{user.displayName}</Text>
      <Text style={styles.muted}>@{user.handle}</Text>
      <Text style={styles.body}>{user.bio}</Text>
      <View style={styles.row}>
        <Pressable onPress={() => setLang(lang === "en" ? "ur" : "en")}>
          <Text style={styles.link}>{lang === "en" ? "اردو" : "English"}</Text>
        </Pressable>
        <Pressable onPress={onLogout}>
          <Text style={styles.link}>{t(lang, "logOut")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0b0f19" },
  pad: { flexGrow: 1, padding: 20, gap: 12, backgroundColor: "#0b0f19" },
  wordmark: { color: gold, fontSize: 42, fontStyle: "italic" },
  muted: { color: "#94a3b8" },
  body: { color: "#f8fafc", fontSize: 16 },
  name: { color: "#f8fafc", fontWeight: "600" },
  note: { color: "#94a3b8", padding: 16 },
  error: { color: "#fca5a5" },
  input: { borderWidth: 1, borderColor: "#334155", borderRadius: 16, color: "#f8fafc", paddingHorizontal: 14, paddingVertical: 10 },
  button: { backgroundColor: gold, borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  buttonText: { color: navy, fontWeight: "700" },
  link: { color: gold, fontSize: 16 },
  row: { flexDirection: "row", gap: 16 },
  card: { padding: 16, borderBottomWidth: 1, borderBottomColor: "#1f2937" },
});

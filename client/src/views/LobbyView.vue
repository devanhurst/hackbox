<script setup lang="ts">
import { reactive, computed, onMounted, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";

import {
  getUserId,
  getRoomCode,
  getUserName,
  setRoomCode,
  setUserName,
  getTwitchAccessToken,
  deleteTwitchAccessToken,
} from "@/lib/browserStorage";
import config from "@/config";
import LobbyPromos from "@/components/LobbyPromos.vue";
import LobbyFooter from "@/components/LobbyFooter.vue";
import { getRoom } from "@/lib/getRoom";
import { setBrowserChrome } from "@/lib/browserChrome";
import type { FindRoomResponse } from "@/types";

interface TwitchData {
  id: number;
  username: string;
  photo: string;
}

const props = defineProps({
  windowHeight: String,
});

const twitchData = ref<TwitchData>();

const updateTwitchData = async (): Promise<void> => {
  const token = getTwitchAccessToken();
  if (!token) return;

  if (!config.twitchClientId) return;

  const response = await fetch(`https://api.twitch.tv/helix/users`, {
    headers: {
      Authorization: "Bearer " + token,
      // Must be the same Twitch app the OAuth token was minted under (the authorize
      // link below uses `config.twitchClientId`) *and* the same one the relay
      // validates against (its TWITCH_CLIENT_ID secret). Twitch 401s a mismatch.
      "Client-Id": config.twitchClientId,
    },
  });

  if (response.ok) {
    const body = await response.json();
    const userData = body.data[0];

    twitchData.value = {
      id: userData.id,
      username: userData.display_name,
      photo: userData.profile_image_url,
    };
  } else {
    deleteTwitchAccessToken();
  }
};

const logOutOfTwitch = () => {
  const yes = confirm("Disconnect from Twitch?");
  if (yes) {
    twitchData.value = undefined;
    deleteTwitchAccessToken();
  }
};

const route = useRoute();
const router = useRouter();
const mounted = ref(false);

// The prerendered HTML can't know what this browser has stored, so reading it
// during setup would make the first client render disagree with that HTML.
onMounted(() => {
  mounted.value = true;
  setBrowserChrome("#7c2fec");
  state.roomCode = (route.query.room as string | undefined)?.slice(0, 4) || getRoomCode();
  state.userName = getUserName();
  updateTwitchData();
  updateRoom();
});

const updateRoom = async () => {
  state.room = await getRoom({ roomCode: state.roomCode as string, userId: getUserId() });
};

const setRoomCodeFromInput = (event: Event) => {
  const target = event.target as HTMLInputElement;
  const newRoomCode = target.value;
  state.roomCode = newRoomCode.toUpperCase();
  updateRoom();
};

const setUserNameFromInput = (event: Event) => {
  const target = event.target as HTMLInputElement;
  const newUserName = target.value;
  state.userName = newUserName.toUpperCase();
};

const canJoin = computed(() => {
  if (state.userName.length === 0) return false;
  if (state.userName.length > 12) return false;
  return state.room.exists;
});

const joinGame = async () => {
  if (state.room.twitchRequired) {
    // The relay validates the Twitch token server-side and rejects an expired,
    // revoked, or wrong-app one. Mirror that here so we don't wave a player
    // through only for the server to kick them: require a *validated* Twitch
    // identity, (re)checking the stored token if we haven't confirmed it yet.
    // updateTwitchData() clears the token when it's no longer valid.
    if (!twitchData.value && getTwitchAccessToken()) {
      await updateTwitchData();
    }
    if (!twitchData.value) {
      alert("Please log in with Twitch before joining this room.");
      return;
    }
  }

  setRoomCode(state.roomCode as string);
  setUserName(state.userName as string);

  router.push("/play");
};

const state = reactive({
  roomCode: "",
  userName: "",
  room: { exists: false, twitchRequired: false } as FindRoomResponse,
});
</script>

<template>
  <div class="lobby-wrapper">
    <nav class="lobby-nav--wrapper">
      <div class="lobby-nav">
        <div class="lobby-nav--left"></div>
        <div class="lobby-nav--center">hackbox</div>
        <div class="lobby-nav--right">
          <div v-if="mounted && config.twitchClientId">
            <div v-if="!twitchData" class="twitch-icon--container__logged-out">
              <a
                :href="`https://id.twitch.tv/oauth2/authorize?client_id=${config.twitchClientId}&redirect_uri=${config.clientUrl}/twitch-auth-callback&response_type=token`"
              >
                <font-awesome-icon icon="fa-brands fa-twitch" class="twitch-icon" />
              </a>
            </div>
            <div
              v-else
              class="twitch-icon--container__logged-in"
              role="button"
              tabindex="0"
              @click="logOutOfTwitch"
            >
              <img class="twitch-photo" width="20" :src="twitchData.photo" />
              <font-awesome-icon icon="fa-brands fa-twitch" class="twitch-icon" />
            </div>
          </div>
        </div>
      </div>
    </nav>
    <section class="lobby-main--wrapper">
      <div class="lobby-main">
        <div class="input-area">
          <label>ROOM CODE</label>
          <input
            class="lobby-text-input"
            type="text"
            maxlength="4"
            :value="state.roomCode"
            @input="setRoomCodeFromInput"
          />
        </div>

        <div class="input-area">
          <label>NAME</label>
          <input
            class="lobby-text-input"
            type="text"
            maxlength="12"
            :value="state.userName"
            @input="setUserNameFromInput"
          />
        </div>

        <button @click="joinGame" :disabled="!canJoin">PLAY</button>
        <p class="terms-disclaimer">
          By clicking Play, you agree to our
          <RouterLink to="/terms">Terms of Service</RouterLink>
        </p>

        <LobbyPromos />
        <LobbyFooter />
      </div>
    </section>
  </div>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;800&display=swap");

.lobby-wrapper {
  display: flex;
  flex-direction: column;
  background-color: #1b0f33;
  font-family: "Nunito", "Helvetica", "sans-serif";
  height: v-bind("props.windowHeight");
}

.lobby-nav--wrapper {
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  min-height: 50px;
  max-height: 50px;
  color: white;
  background: #7c2fec;
}

.lobby-nav {
  display: flex;
  justify-content: center;
  width: 100%;
  min-width: 300px;
  max-width: 350px;
  align-items: center;
  font-size: 28px;
  font-weight: bold;
}

.lobby-nav--left {
  flex: 1;
  display: flex;
  justify-content: start;
}

.lobby-nav--center {
  flex: 1;
  display: flex;
  justify-content: center;
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  /* Fredoka One has a single weight; bold would be synthesized and look clunky. */
  font-weight: normal;
}

.lobby-nav--right {
  flex: 1;
  display: flex;
  justify-content: end;
}

.twitch-icon {
  color: white;
}

.twitch-icon--container__logged-in {
  cursor: pointer;
}

.twitch-photo {
  position: relative;
  left: 35px;
  top: 8px;
  z-index: 10;
  border-radius: 50%;
}

.lobby-main--wrapper {
  /* Fill the space under the nav and scroll inside it. Without flex: 1 and
     min-height: 0 this grows to its content's height, runs past the page
     (body has overflow: hidden) and the bottom can't be reached. */
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  overflow-y: auto;
  overscroll-behavior: contain;
  -ms-overflow-style: none; /* IE and Edge */
  scrollbar-width: none; /* Firefox */
}

.lobby-main--wrapper::-webkit-scrollbar {
  display: none;
}

.lobby-main {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 300px;
  max-width: 350px;
  padding: 20px;
}

.input-area {
  display: flex;
  flex-direction: column;
  margin-block: 6px;
  margin-inline: 20px;
}

label {
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  font-size: 18px;
  margin-left: 4px;
  margin-bottom: 4px;
  letter-spacing: 0.5px;
  color: #f3eaff;
}

.lobby-text-input {
  border: 2px solid #3b2470;
  font-family: inherit;
  font-size: 20px;
  color: #1b0f33;
  background: #ffffff;
  padding: 12px 14px;
  border-radius: 14px;
  font-weight: 800;
  text-transform: uppercase;
}

button {
  border: 0;
  border-radius: 14px;
  margin-top: 16px;
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  font-size: 24px;
  letter-spacing: 1px;
  margin-inline: 20px;
  padding: 18px;
  color: #1b0f33;
  background: #ffd23f;
  box-shadow: 0 5px 0 #c99a00;
  opacity: 0.9;
  transition:
    color 0.2s,
    background 0.2s,
    box-shadow 0.2s,
    opacity 0.2s;
}

button:disabled {
  color: #8a7fa3;
  background: #3b2470;
  box-shadow: 0 5px 0 #2a1854;
}

button:hover {
  cursor: pointer;
}

button:hover:not(:disabled) {
  opacity: 1;
}

.terms-disclaimer {
  margin: 14px 20px 0;
  text-align: center;
  font-size: 13px;
  color: #a99cc4;
}

.terms-disclaimer a {
  color: #f3eaff;
}
</style>
